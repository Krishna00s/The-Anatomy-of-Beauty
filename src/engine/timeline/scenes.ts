import type { SceneConfig, SceneId, SequenceManifest } from "./types";

const MANIFEST_VERSION_QUERY = "recon24fps-v5";

export const SCENE_CONFIGS: Record<SceneId, SceneConfig> = {
  aadhya: {
    id: "aadhya",
    title: "Aadhya",
    subtitle: "Traditional Bridal Makeup",
    manifestUrl: `/sequences/aadhya/manifest.json?v=${MANIFEST_VERSION_QUERY}`,
    // Subject sits in the right third (x ~0.55..0.82) across bridal poses.
    focalPoint: { x: 0.74, y: 0.3 },
  },
  meera: {
    id: "meera",
    title: "Meera",
    subtitle: "Contemporary Glamour",
    manifestUrl: `/sequences/meera/manifest.json?v=${MANIFEST_VERSION_QUERY}`,
    // Subject sits in the right third (x ~0.58..0.86) from turn-back to close-up.
    focalPoint: { x: 0.8, y: 0.3 },
  },
};

const manifestCache = new Map<SceneId, SequenceManifest>();
const inFlightManifests = new Map<SceneId, Promise<SequenceManifest>>();

export async function loadSceneManifest(
  sceneId: SceneId,
  signal?: AbortSignal
): Promise<SequenceManifest> {
  const cached = manifestCache.get(sceneId);
  if (cached) {
    return cached;
  }

  let pending = inFlightManifests.get(sceneId);
  if (!pending) {
    const config = SCENE_CONFIGS[sceneId];
    pending = fetch(config.manifestUrl, { cache: "no-cache" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            `Failed to load manifest for "${sceneId}": HTTP ${response.status}`
          );
        }
        const manifest = (await response.json()) as SequenceManifest;
        if (
          manifest.version < 5 ||
          typeof manifest.assetVersion !== "string" ||
          !manifest.assetVersion.startsWith("recon24fps-v5-")
        ) {
          throw new Error(
            `Stale or unversioned manifest received for "${sceneId}"`
          );
        }
        manifestCache.set(sceneId, manifest);
        return manifest;
      })
      .finally(() => {
        inFlightManifests.delete(sceneId);
      });

    inFlightManifests.set(sceneId, pending);
  }

  if (!signal) {
    return pending;
  }

  if (signal.aborted) {
    throw new DOMException("Manifest request aborted", "AbortError");
  }

  return new Promise<SequenceManifest>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Manifest request aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(
      (manifest) => {
        signal.removeEventListener("abort", onAbort);
        resolve(manifest);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

export function getAssetKey(sceneId: SceneId, assetIndex: number): string {
  return `${sceneId}:${assetIndex}`;
}

export function getAssetUrl(
  manifest: SequenceManifest,
  assetIndex: number
): string {
  const asset = manifest.uniqueAssets[assetIndex];
  return `${manifest.basePath}/${asset.file}?v=${encodeURIComponent(manifest.assetVersion)}`;
}
