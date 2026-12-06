// The camera maths for the weave-to-worn lens, kept free of React so a frame
// costs one style write.

export interface Size {
  width: number;
  height: number;
}

export interface CameraInput {
  stage: Size;
  photo: Size;
  anchor: [number, number];
  closeZoom: number;
  /** 0 is the weave, 100 is the whole photo. */
  distance: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/**
 * Size and transform for the photo. Its base size fits inside the stage
 * (scale 1 is the whole photo). The close end covers the stage times
 * closeZoom with the anchor centred, clamped so the stage stays covered.
 * Scale moves exponentially; position follows the scale.
 */
export function cameraFrame({ stage, photo, anchor, closeZoom, distance }: CameraInput) {
  const fit = Math.min(stage.width / photo.width, stage.height / photo.height);
  const width = photo.width * fit;
  const height = photo.height * fit;
  const closeScale = Math.max(stage.width / width, stage.height / height) * closeZoom;
  const scale = Math.pow(closeScale, 1 - distance / 100);
  const closeness = closeScale === 1 ? 1 : (scale - 1) / (closeScale - 1);

  const wideX = (stage.width - width) / 2;
  const wideY = (stage.height - height) / 2;
  const closeW = width * closeScale;
  const closeH = height * closeScale;
  const closeX = clamp(stage.width / 2 - closeW * anchor[0], stage.width - closeW, 0);
  const closeY = clamp(stage.height / 2 - closeH * anchor[1], stage.height - closeH, 0);

  return {
    width,
    height,
    transform: `translate3d(${mix(wideX, closeX, closeness)}px, ${mix(wideY, closeY, closeness)}px, 0) scale(${scale})`,
  };
}
