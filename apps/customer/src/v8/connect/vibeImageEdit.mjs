import { imageResultForHost } from "./customerScope.mjs";

export function vibeImageForUpload(result) {
  const image = imageResultForHost(result);
  return {
    name: image.name,
    type: image.type,
    size: result.blob.size,
    dataUrl: image.data,
  };
}
