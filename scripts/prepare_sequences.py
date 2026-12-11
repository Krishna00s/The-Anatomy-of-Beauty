#!/usr/bin/env python3
"""
Prepare deduplicated, versioned WebP frame sequences and manifests for The Anatomy of Beauty.

Reads the optimized source ZIP archives in Docs/ without modifying them, extracts
each scene to a temporary directory, validates WebP headers, dimensions, and
sequential naming, performs exact byte-identical SHA-256 deduplication per
scene, copies unique physical frames untouched to
public/sequences/<scene>/<assetVersion>/frames/, and writes
public/sequences/<scene>/manifest.json.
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
    expected_frames: int
    fps: int
    expected_width: int = 1920
    expected_height: int = 1080


SCENES: Tuple[SceneSpec, ...] = (
    SceneSpec(
        slug="aadhya",
        title="Aadhya",
        subtitle="Traditional Bridal Makeup",
        archive_name="Aadhya_Optimized_1080p.zip",
        archive_prefix="Aadhya",
        expected_frames=400,
        fps=20,
    ),
    SceneSpec(
        slug="meera",
        title="Meera",
        subtitle="Contemporary Glamour",
        archive_name="Meera_Optimized_1080p.zip",
        archive_prefix="Meera",
        expected_frames=200,
        fps=20,
    ),
)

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


def prepare_scene(project_root: Path, spec: SceneSpec, temp_root: Path) -> dict:
    archive_path = project_root / "Docs" / spec.archive_name
    if not archive_path.is_file():
        raise FileNotFoundError(f"Missing source archive: {archive_path}")

    extract_dir = temp_root / spec.slug
    extract_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(archive_path, "r") as zf:
        corrupt_member = zf.testzip()
        if corrupt_member is not None:
            raise ValueError(f"CRC check failed in {archive_path}: {corrupt_member}")

        members = [m for m in zf.infolist() if not m.is_dir()]
        if len(members) != spec.expected_frames:
            raise ValueError(
                f"{spec.slug}: expected {spec.expected_frames} frames, found {len(members)}"
            )
        zf.extractall(extract_dir)

    scene_extract_dir = extract_dir / spec.archive_prefix
    if not scene_extract_dir.is_dir():
        raise FileNotFoundError(
            f"Expected extracted directory {scene_extract_dir} not found"
        )

    extracted_files = sorted(
        p for p in scene_extract_dir.iterdir() if p.is_file()
    )
    if len(extracted_files) != spec.expected_frames:
        raise ValueError(
            f"{spec.slug}: expected {spec.expected_frames} files in {scene_extract_dir}, "
            f"found {len(extracted_files)}"
        )

    # Validate exact sequential naming 0001..N
    for expected_idx, file_path in enumerate(extracted_files, start=1):
        match = FRAME_NAME_RE.match(file_path.name)
        if not match or int(match.group(1)) != expected_idx:
            raise ValueError(
                f"{spec.slug}: unexpected sequence file {file_path.name} "
                f"at position {expected_idx}"
            )

    out_scene_dir = project_root / "public" / "sequences" / spec.slug
    if out_scene_dir.exists():
        shutil.rmtree(out_scene_dir)

    # First pass over extracted files to compute deduplicated assets and deterministic version tag.
    staging_frames_dir = temp_root / f"{spec.slug}-staging"
    staging_frames_dir.mkdir(parents=True, exist_ok=True)

    hash_to_asset: Dict[str, dict] = {}
    unique_assets: List[dict] = []
    logical_frames: List[dict] = []
    total_logical_bytes = 0
    total_unique_bytes = 0
    version_hasher = hashlib.sha256()

    for logical_index, src_path in enumerate(extracted_files):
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

    asset_version = f"opt1080p-v2-{version_hasher.hexdigest()[:8]}"
    out_frames_dir = out_scene_dir / asset_version / "frames"
    out_frames_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(staging_frames_dir), str(out_frames_dir))

    manifest = {
        "version": 2,
        "assetVersion": asset_version,
        "sourceArchive": spec.archive_name,
        "scene": spec.slug,
        "title": spec.title,
        "subtitle": spec.subtitle,
        "fps": spec.fps,
        "durationSeconds": round(spec.expected_frames / spec.fps, 4),
        "width": spec.expected_width,
        "height": spec.expected_height,
        "format": "webp",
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

    return {
        "scene": spec.slug,
        "assetVersion": asset_version,
        "logicalFrameCount": manifest["logicalFrameCount"],
        "uniqueFrameCount": manifest["uniqueFrameCount"],
        "logicalBytes": total_logical_bytes,
        "uniqueBytes": total_unique_bytes,
        "manifestPath": str(manifest_path.relative_to(project_root)),
    }


def main() -> int:
    project_root = Path(__file__).resolve().parent.parent
    results = []

    with tempfile.TemporaryDirectory(prefix="art-of-makeup-prep-") as tmp:
        temp_root = Path(tmp)
        for spec in SCENES:
            summary = prepare_scene(project_root, spec, temp_root)
            results.append(summary)

    print(json.dumps({"status": "ok", "scenes": results}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
