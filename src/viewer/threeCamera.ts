import type { PerspectiveCamera } from 'three';
import { cameraEye, toViewerSpace, type OrbitCamera } from './camera';

/** Positions a z-up Three.js camera at the orbit's eye, in mirrored viewer space. */
export function placeCamera(camera: PerspectiveCamera, cam: OrbitCamera): void {
  const eye = toViewerSpace(cameraEye(cam));
  const target = toViewerSpace(cam.target);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
}

/**
 * Frames the scene in the viewport area below the top `topInset` CSS px (the
 * toolbar strip): the view is sized and centred as if the canvas were only
 * `height - topInset` tall, then drawn into the whole canvas shifted down by
 * the inset. An inset of 0, or one that leaves no area, is the plain full view.
 */
export function frameViewport(
  camera: PerspectiveCamera,
  width: number,
  height: number,
  topInset: number,
): void {
  const free = height - topInset;
  if (topInset <= 0 || free <= 0) {
    camera.aspect = width / height;
    camera.clearViewOffset();
  } else {
    camera.aspect = width / free;
    camera.setViewOffset(width, free, 0, -topInset, width, height);
  }
  camera.updateProjectionMatrix();
}
