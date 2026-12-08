// One place that makes every GLTFLoader in the game.
//
// iPhone / iPad fix (black models): three's GLTFLoader decodes textures with
// createImageBitmap on Safari 17+ and in every WebKit view whose user agent doesn't
// say "Safari" (the home-screen app, Chrome and other browsers on iOS). iOS WebKit has
// a long-standing problem there: once a page holds many large ImageBitmaps, new
// ones upload to the GPU as black. With 60+ models, each with a 1024px colour atlas,
// the release crossed that line, so models drew black. On Apple WebKit the textures
// are decoded with plain <img> elements instead (the same WebP files, no visual change);
// other browsers keep the faster ImageBitmap path.
// ?textures=image | ?textures=bitmap forces one path (testing).
import { TextureLoader } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Every iOS / iPadOS browser and desktop Safari (all Apple WebKit). */
export function isAppleWebKit(ua: string, maxTouchPoints = 0): boolean {
  if (/iP(hone|ad|od)/.test(ua)) return true;
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return true; // iPadOS asks for desktop sites
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Android|Edg\//.test(ua);
}

/** Decode model textures with <img> elements instead of ImageBitmaps? */
export function useImageElementTextures(): boolean {
  if (typeof navigator === 'undefined') return false;
  let forced: string | null = null;
  try { forced = new URLSearchParams(location.search).get('textures'); } catch { /* no location */ }
  if (forced === 'image') return true;
  if (forced === 'bitmap') return false;
  return isAppleWebKit(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

export function makeGLTFLoader(): GLTFLoader {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  if (useImageElementTextures()) {
    // the parser picks its texture loader when it is made; a plugin runs right after that and
    // before any texture is read, so it can swap in the <img> loader for this file
    loader.register((parser) => {
      const images = new TextureLoader(parser.options.manager);
      images.setCrossOrigin(parser.options.crossOrigin);
      (parser as unknown as { textureLoader: TextureLoader }).textureLoader = images;
      return { name: 'chaos-clash-image-element-textures' };
    });
  }
  return loader;
}
