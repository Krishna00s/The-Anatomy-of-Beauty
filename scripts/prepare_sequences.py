#!/usr/bin/env python3
"""
Prepare deduplicated, versioned WebP frame sequences and manifests for The Anatomy of Beauty.

Reads the final approved reconstructed ZIP archives from reconstructed_assets/ (or Docs/)
without modifying them, validates WebP bitstreams, dimensions, archive CRC integrity,
sequential naming, and combined archive size (< 35,000,000 bytes), performs exact
byte-identical SHA-256 deduplication per scene, stages and verifies unique physical frames
in public/sequences/<scene>/<assetVersion>/frames/, writes updated manifests, and removes
obsolete versioned frame directories only after replacement validation succeeds.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import struct
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple


@dataclass(frozen=True)
class SceneSpec:
    slug: str
    title: str
    subtitle: str
    archive_name: str
    archive_prefix: str
    archive_frame_count: int
    retained_frame_count: int
    fps: int
    expected_width: int
    expected_height: int


SCENES: Tuple[SceneSpec, ...] = (
    SceneSpec(
        slug="aadhya",
        title="Aadhya",
        subtitle="Traditional Bridal Makeup",
        archive_name="Aadhya_Reconstructed_24fps_Optimized.zip",
        archive_prefix="",
        archive_frame_count=480,
        retained_frame_count=456,
        fps=24,
        expected_width=1280,
        expected_height=720,
    ),
    SceneSpec(
        slug="meera",
        title="Meera",
        subtitle="Contemporary Glamour",
        archive_name="Meera_Reconstructed_24fps_Optimized.zip",
        archive_prefix="",
        archive_frame_count=240,
        retained_frame_count=240,
        fps=24,
        expected_width=1920,
        expected_height=1080,
    ),
)

MAX_COMBINED_ARCHIVE_BYTES = 35_000_000

FRAME_NAME_RE = re.compile(r"^frame_(\d{4})\.webp$")


def parse_webp_header(data: bytes) -> Tuple[str, int, int]:
    """Validate RIFF/WEBP header and extract bitstream format and dimensions."""
    if len(data) < 30 or data[0:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("Invalid RIFF/WEBP signature")

    chunk = data[12:16]
    if chunk == b"VP8 ":
        if data[23:26] != b"\x9d\x01\x2a":
            raise ValueError("Invalid VP8 keyframe start code")
        width = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        height = struct.unpack("<H", data[28:30])[0] & 0x3FFF
        return "webp-vp8", width, height

    if chunk == b"VP8L":
        if data[20] != 0x2F:
            raise ValueError("Invalid VP8L signature byte")
        bits = int.from_bytes(data[21:25], "little")
        width = (bits & 0x3FFF) + 1
        height = ((bits >> 14) & 0x3FFF) + 1
        return "webp-vp8l", width, height

    if chunk == b"VP8X":
        width = int.from_bytes(data[24:27], "little") + 1
        height = int.from_bytes(data[27:30], "little") + 1
        return "webp-vp8x", width, height

    raise ValueError(f"Unsupported WebP chunk: {chunk!r}")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_archive_path(project_root: Path, archive_name: str) -> Path:
    for folder in ("reconstructed_assets", "Docs"):
        candidate = project_root / folder / archive_name
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        f"Missing approved source archive {archive_name} in reconstructed_assets/ or Docs/"
    )


def prepare_scene(
    project_root: Path, spec: SceneSpec, temp_root: Path, global_start: int
) -> dict:
    archive_path = resolve_archive_path(project_root, spec.archive_name)

    extract_dir = temp_root / spec.slug
    extract_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(archive_path, "r") as zf:
        corrupt_member = zf.testzip()
        if corrupt_member is not None:
            raise ValueError(f"CRC check failed in {archive_path}: {corrupt_member}")

        members = [m for m in zf.infolist() if not m.is_dir()]
        if len(members) != spec.archive_frame_count:
            raise ValueError(
                f"{spec.slug}: expected {spec.archive_frame_count} archive frames, found {len(members)}"
            )
        zf.extractall(extract_dir)

    scene_extract_dir = (
        extract_dir / spec.archive_prefix if spec.archive_prefix else extract_dir
    )
    if not scene_extract_dir.is_dir():
        raise FileNotFoundError(
            f"Expected extracted directory {scene_extract_dir} not found"
        )

    extracted_files = sorted(
        p for p in scene_extract_dir.iterdir() if p.is_file()
    )
    if len(extracted_files) != spec.archive_frame_count:
        raise ValueError(
            f"{spec.slug}: expected {spec.archive_frame_count} files in {scene_extract_dir}, "
            f"found {len(extracted_files)}"
        )

    # Validate exact sequential naming 0001..archive_frame_count across the full backup archive
    for expected_idx, file_path in enumerate(extracted_files, start=1):
        match = FRAME_NAME_RE.match(file_path.name)
        if not match or int(match.group(1)) != expected_idx:
            raise ValueError(
                f"{spec.slug}: unexpected sequence file {file_path.name} "
                f"at position {expected_idx}"
            )

    # Retain only approved frame range 0001..retained_frame_count inclusive
    retained_files = extracted_files[: spec.retained_frame_count]

    out_scene_dir = project_root / "public" / "sequences" / spec.slug
    out_scene_dir.mkdir(parents=True, exist_ok=True)
    previous_dirs = [p for p in out_scene_dir.iterdir() if p.is_dir()]

    # First pass over extracted files to compute deduplicated assets and deterministic version tag.
    staging_frames_dir = temp_root / f"{spec.slug}-staging"
    staging_frames_dir.mkdir(parents=True, exist_ok=True)

    hash_to_asset: Dict[str, dict] = {}
    unique_assets: List[dict] = []
    logical_frames: List[dict] = []
    total_logical_bytes = 0
    total_unique_bytes = 0
    version_hasher = hashlib.sha256()

    for logical_index, src_path in enumerate(retained_files):
        raw_bytes = src_path.read_bytes()
        file_size = len(raw_bytes)
        total_logical_bytes += file_size

        codec, width, height = parse_webp_header(raw_bytes)
        if width != spec.expected_width or height != spec.expected_height:
            raise ValueError(
                f"{spec.slug}/{src_path.name}: expected {spec.expected_width}x{spec.expected_height}, "
                f"got {width}x{height} ({codec})"
            )

        digest = hashlib.sha256(raw_bytes).hexdigest()
        version_hasher.update(digest.encode("ascii"))
        asset = hash_to_asset.get(digest)

        if asset is None:
            asset_index = len(unique_assets)
            asset_filename = f"{asset_index + 1:04d}.webp"
            dest_path = staging_frames_dir / asset_filename
            shutil.copyfile(src_path, dest_path)

            # Verify byte-identical copy
            if sha256_file(dest_path) != digest:
                raise RuntimeError(
                    f"Integrity verification failed after copying {dest_path}"
                )

            asset = {
                "index": asset_index,
                "file": asset_filename,
                "bytes": file_size,
                "sha256": digest,
                "firstLogicalIndex": logical_index,
            }
            hash_to_asset[digest] = asset
            unique_assets.append(asset)
            total_unique_bytes += file_size

        logical_frames.append(
            {
                "logicalIndex": logical_index,
                "frameNumber": logical_index + 1,
                "originalName": src_path.name,
                "assetIndex": asset["index"],
                "file": asset["file"],
            }
        )

    asset_version = f"recon24fps-v5-{version_hasher.hexdigest()[:8]}"
    out_frames_dir = out_scene_dir / asset_version / "frames"
    if out_frames_dir.parent.exists():
        shutil.rmtree(out_frames_dir.parent)
    out_frames_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(staging_frames_dir), str(out_frames_dir))

    manifest = {
        "version": 5,
        "assetVersion": asset_version,
        "sourceArchive": spec.archive_name,
        "sourceArchiveFrameCount": spec.archive_frame_count,
        "archiveBytes": archive_path.stat().st_size,
        "scene": spec.slug,
        "title": spec.title,
        "subtitle": spec.subtitle,
        "fps": spec.fps,
        "durationSeconds": round(len(logical_frames) / spec.fps, 4),
        "width": spec.expected_width,
        "height": spec.expected_height,
        "format": "webp",
        "globalStart": global_start,
        "globalEnd": global_start + len(logical_frames) - 1,
        "logicalFrameCount": len(logical_frames),
        "uniqueFrameCount": len(unique_assets),
        "logicalBytes": total_logical_bytes,
        "uniqueBytes": total_unique_bytes,
        "basePath": f"/sequences/{spec.slug}/{asset_version}/frames",
        "uniqueAssets": unique_assets,
        "frames": logical_frames,
    }

    manifest_path = out_scene_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # Verify manifest and all referenced physical frames exist before removing obsolete directories.
    for frame in logical_frames:
        frame_file = out_frames_dir / frame["file"]
        if not frame_file.is_file():
            raise RuntimeError(f"Missing verified frame file {frame_file}")

    for old_dir in previous_dirs:
        if old_dir.name != asset_version and old_dir.exists():
            shutil.rmtree(old_dir)

    return {
        "scene": spec.slug,
        "archivePath": str(archive_path.relative_to(project_root)),
        "archiveBytes": archive_path.stat().st_size,
        "assetVersion": asset_version,
        "globalStart": global_start,
        "globalEnd": global_start + len(logical_frames) - 1,
        "logicalFrameCount": manifest["logicalFrameCount"],
        "uniqueFrameCount": manifest["uniqueFrameCount"],
        "logicalBytes": total_logical_bytes,
        "uniqueBytes": total_unique_bytes,
        "manifestPath": str(manifest_path.relative_to(project_root)),
    }


def main() -> int:
    project_root = Path(__file__).resolve().parent.parent
    combined_archive_bytes = sum(
        resolve_archive_path(project_root, spec.archive_name).stat().st_size
        for spec in SCENES
    )
    if combined_archive_bytes >= MAX_COMBINED_ARCHIVE_BYTES:
        raise ValueError(
            f"Combined archive size {combined_archive_bytes} exceeds {MAX_COMBINED_ARCHIVE_BYTES} bytes"
        )

    results = []
    global_cursor = 0

    with tempfile.TemporaryDirectory(prefix="art-of-makeup-prep-") as tmp:
        temp_root = Path(tmp)
        for spec in SCENES:
            summary = prepare_scene(project_root, spec, temp_root, global_cursor)
            global_cursor += spec.retained_frame_count
            results.append(summary)

    print(
        json.dumps(
            {
                "status": "ok",
                "combinedArchiveBytes": combined_archive_bytes,
                "scenes": results,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
