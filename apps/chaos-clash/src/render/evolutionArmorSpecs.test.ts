import { expect,it } from 'vitest';
import { armorBindings } from './evolutionArmorSpecs';

it('binds named pieces independently of stock skeleton index and glTF punctuation',()=>{
  const rig=['pelvis','armR','head','arm.L','hull'].map(name=>({name}));
  expect(armorBindings('cyberYeti',rig)).toEqual({card:'cyberYeti',bones:[2,3,1]});
  expect(armorBindings('woollyMammoth',rig)).toEqual({card:'woollyMammoth',bones:[2,4]});
  expect(armorBindings('cyberYeti',rig.slice(2))).toBeUndefined();
});
