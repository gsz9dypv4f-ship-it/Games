import {expect,it} from 'vitest';
import {BufferAttribute} from 'three';
import {isRigidSkin} from './rigidSkin';
it('specialises only exact single-joint models including normalised swatches',()=>{
  const narrow=new BufferAttribute(new Uint8Array([255,0,0,0,255,0,0,0]),4,true);
  expect(isRigidSkin(narrow)).toBe(true);
  expect(isRigidSkin(new BufferAttribute(new Float32Array([1,0,0,0,.9999,.0001,0,0]),4))).toBe(false);
  expect(isRigidSkin(new BufferAttribute(new Uint8Array([254,1,0,0]),4,true))).toBe(false);
  expect(isRigidSkin(undefined)).toBe(false);
});
