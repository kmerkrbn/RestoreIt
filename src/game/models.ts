import * as THREE from 'three';
import type { DebrisItem, LostItem, PlayerAppearance, ToolId } from './types';

export interface PlayerAvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  toolMesh: THREE.Group;
  setTool: (tool: ToolId) => void;
  setAppearance: (app: PlayerAppearance) => void;
  triggerEmote: () => void;
  setWalking: (speedRatio: number, t: number, usingTool: boolean, crouching?: boolean) => void;
}

export function createPlayerAvatar(
  shirtHex: string,
  shadowTex: THREE.CanvasTexture,
  initialAppearance?: Partial<PlayerAppearance>,
): PlayerAvatarRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.skinColor ?? '#d9aa82', roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.hairColor ?? '#261d15', roughness: 0.85 });
  const pantMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.pantsColor ?? '#1e2b3a', roughness: 0.8 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.65, metalness: 0.12 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.shirtColor ?? shirtHex, roughness: 0.56 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x132030, roughness: 0.72 });
  const reflectiveMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.45, emissive: 0x94a3b8, emissiveIntensity: 0.18 });
  const capDomeMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.capColor ?? '#0f172a', roughness: 0.68 });
  const capBrimMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.shirtColor ?? shirtHex, roughness: 0.5 });
  const pouchMat = new THREE.MeshStandardMaterial({ color: initialAppearance?.beltColor ?? '#5c4028', roughness: 0.82 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1c3554, roughness: 0.7 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.45 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d0, roughness: 0.24, metalness: 0.86 });
  const kneePadMat = new THREE.MeshStandardMaterial({ color: 0x1b222c, roughness: 0.6, metalness: 0.2 });

  // Ground contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 22),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Articulated hip/pelvis root for bounce & lean
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.88;
  root.add(bodyGroup);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 14), pantMat);
  pelvis.scale.set(1.22, 1, 0.82);
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  // Utility tool belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.065, 16), bootMat);
  belt.scale.set(1.18, 1, 0.85);
  belt.position.y = 0.08;
  bodyGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), metalMat);
  buckle.position.set(0, 0.08, 0.17);
  bodyGroup.add(buckle);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.08), pouchMat);
  pouch.position.set(-0.22, 0.04, 0.02);
  bodyGroup.add(pouch);
  const pouchR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.07), pouchMat);
  pouchR.position.set(0.21, 0.04, 0.02);
  bodyGroup.add(pouchR);

  // Articulated legs (Hip -> Thigh -> Knee -> Calf -> Boot)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, -0.05, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 6, 12), pantMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.4;
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.06), kneePadMat);
    kneePad.position.set(0, -0.02, 0.065);
    knee.add(kneePad);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.26, 6, 12), pantMat);
    calf.position.y = -0.18;
    calf.castShadow = true;
    knee.add(calf);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.12, 0.26), bootMat);
    boot.position.set(0, -0.37, 0.048);
    boot.castShadow = true;
    knee.add(boot);

    bodyGroup.add(hip);
    return { hip, knee };
  };
  const leftLegRig = buildLeg(-1);
  const rightLegRig = buildLeg(1);

  // Sculpted upper torso + shoulders + collar
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.185, 0.52, 16), shirtMat);
  torso.scale.set(1.12, 1, 0.72);
  torso.position.y = 0.36;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const shoulderPad = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.3, 6, 12), shirtMat);
  shoulderPad.rotation.z = Math.PI / 2;
  shoulderPad.position.y = 0.54;
  shoulderPad.scale.set(1, 1, 0.85);
  shoulderPad.castShadow = true;
  bodyGroup.add(shoulderPad);

  // Safety vest straps + reflective chest band + utility pocket
  [-0.12, 0.12].forEach((ox) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.48, 0.31), vestMat);
    strap.position.set(ox, 0.35, 0.01);
    bodyGroup.add(strap);
    const ref = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.032, 0.315), reflectiveMat);
    ref.position.set(ox, 0.32, 0.01);
    bodyGroup.add(ref);
  });
  const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.03), vestMat);
  chestPocket.position.set(-0.08, 0.42, 0.16);
  bodyGroup.add(chestPocket);

  // Chemical / pressure backpack tank with coiled hose
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 6, 12), packMat);
  tank.position.set(-0.04, 0.4, -0.22);
  tank.castShadow = true;
  bodyGroup.add(tank);
  const tankCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.075, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 }),
  );
  tankCap.position.set(-0.04, 0.63, -0.22);
  bodyGroup.add(tankCap);
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.04, 0.24, -0.22),
    new THREE.Vector3(0.28, 0.22, -0.18),
    new THREE.Vector3(0.32, 0.28, 0.06),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.018, 6, false), bootMat);
  bodyGroup.add(hose);

  // Articulated arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Gloved Hand)
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.29, 0.54, 0.01);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 6, 10), shirtMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.2, 6, 10), skinMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbow.add(forearm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), gloveMat);
    glove.scale.set(0.95, 1.05, 1.15);
    glove.position.set(0, -0.26, 0.01);
    elbow.add(glove);

    bodyGroup.add(shoulder);
    return { shoulder, elbow };
  };
  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);

  const toolMesh = new THREE.Group();
  toolMesh.position.set(0, -0.26, 0.06);
  rightArmRig.elbow.add(toolMesh);

  // Head + neck + hair + technician cap + sunglasses
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.68;
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.12, 10), skinMat);
  neck.position.y = 0.02;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), skinMat);
  head.scale.set(0.94, 1.06, 0.98);
  head.position.y = 0.18;
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.set(0, 0.2, -0.02);
  headGroup.add(hair);

  const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), capDomeMat);
  capDome.position.set(0, 0.22, -0.01);
  headGroup.add(capDome);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.17), capBrimMat);
  capBrim.position.set(0, 0.24, 0.17);
  capBrim.rotation.x = 0.08;
  headGroup.add(capBrim);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.055, 0.04), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.88 }));
  visor.position.set(0, 0.18, 0.145);
  visor.visible = initialAppearance?.glasses ?? true;
  headGroup.add(visor);

  let currentTool: ToolId = 'skimmer';
  const setTool = (tool: ToolId) => {
    currentTool = tool;
    while (toolMesh.children.length > 0) {
      toolMesh.remove(toolMesh.children[0]);
    }
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.8 });

    if (tool === 'skimmer') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.55, 8), poleMat);
      pole.rotation.x = Math.PI / 2;
      pole.position.z = 0.72;
      toolMesh.add(pole);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.022, 8, 20), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 }));
      frame.rotation.x = Math.PI / 2;
      frame.position.z = 1.56;
      toolMesh.add(frame);
      const net = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72, side: THREE.DoubleSide, wireframe: true }));
      net.rotation.x = Math.PI / 2;
      net.position.z = 1.56;
      toolMesh.add(net);
    } else if (tool === 'brush') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 8), new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.42 }));
      pole.rotation.x = Math.PI / 2;
      pole.position.z = 0.65;
      toolMesh.add(pole);
      const headBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.085, 0.14), new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.42 }));
      headBar.position.z = 1.38;
      toolMesh.add(headBar);
      const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.12), new THREE.MeshStandardMaterial({ color: 0xecfdf5, roughness: 0.9 }));
      bristles.position.set(0, -0.065, 1.38);
      toolMesh.add(bristles);
    } else if (tool === 'sponge') {
      const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.95 }));
      sponge.position.set(0, 0, 0.16);
      toolMesh.add(sponge);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.2), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.98 }));
      pad.position.set(0, -0.07, 0.16);
      toolMesh.add(pad);
    } else if (tool === 'vacuum') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.48, 10), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.6 }));
      pole.rotation.x = Math.PI / 2;
      pole.position.z = 0.68;
      toolMesh.add(pole);
      const vacHead = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.28), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.36 }));
      vacHead.position.z = 1.42;
      toolMesh.add(vacHead);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.58, 10), bootMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, -0.04, 1.42);
      toolMesh.add(wheel);
    } else if (tool === 'pressure' || tool === 'foam' || tool === 'chemical') {
      const bodyColor = tool === 'pressure' ? 0xd97706 : tool === 'foam' ? 0x0284c7 : 0x7c3aed;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.38), new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32 }));
      body.position.set(0, 0.03, 0.18);
      toolMesh.add(body);
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 1.02, 8), metalMat);
      lance.rotation.x = Math.PI / 2;
      lance.position.set(0, 0.03, 0.84);
      toolMesh.add(lance);
      if (tool === 'foam') {
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.9, roughness: 0.2 }));
        bottle.position.set(0, -0.1, 0.36);
        toolMesh.add(bottle);
      }
      if (tool === 'chemical') {
        const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 0.45, roughness: 0.2 }));
        vial.position.set(0, -0.09, 0.34);
        toolMesh.add(vial);
      }
    } else {
      const remote = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.2), packMat);
      remote.position.set(0, 0.02, 0.18);
      toolMesh.add(remote);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), metalMat);
      ant.position.set(0.08, 0.14, 0.12);
      toolMesh.add(ant);
    }
  };

  setTool('skimmer');

  let emoteTimer = 0;
  const triggerEmote = () => {
    emoteTimer = 1.65;
  };

  const setAppearance = (app: PlayerAppearance) => {
    skinMat.color.set(app.skinColor);
    shirtMat.color.set(app.shirtColor);
    capBrimMat.color.set(app.shirtColor);
    pantMat.color.set(app.pantsColor);
    capDomeMat.color.set(app.capColor);
    hairMat.color.set(app.hairColor);
    pouchMat.color.set(app.beltColor);
    visor.visible = app.glasses;
  };

  const setWalking = (speedRatio: number, t: number, usingTool: boolean, crouching = false) => {
    const stride = Math.min(1.45, speedRatio);
    const sprinting = stride > 1.15;
    const phase = t * (sprinting ? 14.2 : 9.2);
    const moving = stride > 0.05;
    if (emoteTimer > 0) emoteTimer = Math.max(0, emoteTimer - 0.016);
    const waving = emoteTimer > 0 && !moving && !usingTool;

    const breathe = Math.sin(t * 2.1) * 0.016;
    const bounce = moving ? Math.abs(Math.sin(phase)) * (sprinting ? 0.075 : 0.052) * stride : 0;
    const crouchDrop = crouching && !moving ? -0.22 : 0;
    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, 0.88 + bounce + breathe + crouchDrop, 0.2);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(
      bodyGroup.rotation.x,
      crouching && !moving ? 0.26 : moving ? (sprinting ? 0.16 : 0.08 * stride) : usingTool ? 0.14 : 0,
      0.18,
    );
    bodyGroup.rotation.y = moving ? Math.sin(phase) * 0.07 * stride : Math.sin(t * 1.1) * 0.025;
    bodyGroup.rotation.z = moving ? Math.cos(phase) * 0.025 * stride : Math.sin(t * 0.8) * 0.018;

    // Articulated leg hip + knee flex (with kneel/crouch support)
    const lSwing = moving ? Math.sin(phase) * (sprinting ? 0.68 : 0.54) * stride : crouching ? -0.58 : 0;
    const rSwing = moving ? -Math.sin(phase) * (sprinting ? 0.68 : 0.54) * stride : crouching ? -0.45 : 0;
    leftLegRig.hip.rotation.x = THREE.MathUtils.lerp(leftLegRig.hip.rotation.x, lSwing, 0.22);
    rightLegRig.hip.rotation.x = THREE.MathUtils.lerp(rightLegRig.hip.rotation.x, rSwing, 0.22);
    leftLegRig.knee.rotation.x = THREE.MathUtils.lerp(
      leftLegRig.knee.rotation.x,
      moving ? Math.max(0.06, -Math.sin(phase - 0.6) * (sprinting ? 0.88 : 0.7) * stride) : crouching ? 1.12 : 0.04,
      0.22,
    );
    rightLegRig.knee.rotation.x = THREE.MathUtils.lerp(
      rightLegRig.knee.rotation.x,
      moving ? Math.max(0.06, Math.sin(phase - 0.6) * (sprinting ? 0.88 : 0.7) * stride) : crouching ? 0.96 : 0.04,
      0.22,
    );

    headGroup.rotation.y = waving ? Math.sin(t * 5) * 0.14 : Math.sin(t * 0.9) * 0.08;
    headGroup.rotation.x = usingTool ? 0.16 : crouching ? -0.18 : -bodyGroup.rotation.x * 0.55;

    let rShX = -0.42;
    let rElX = -0.42;
    let lShX = moving ? Math.sin(phase) * (sprinting ? 0.62 : 0.42) * stride : -0.22;
    let lElX = moving ? (sprinting ? -0.9 : -0.38) : -0.3;
    let rShZ = -0.22;
    let lShZ = 0.14;

    if (waving) {
      lShX = -2.45;
      lShZ = 0.55 + Math.sin(t * 14) * 0.38;
      lElX = -0.45 + Math.cos(t * 14) * 0.25;
      rShX = -0.3;
      rElX = -0.3;
    } else if (usingTool) {
      if (currentTool === 'brush' || currentTool === 'sponge') {
        rShX = -0.78 + Math.sin(t * 16) * 0.2;
        rElX = -0.62 + Math.cos(t * 16) * 0.24;
        lShX = -0.72 + Math.sin(t * 16) * 0.16;
        lElX = -0.58;
        rShZ = Math.sin(t * 16) * 0.12;
      } else if (currentTool === 'skimmer') {
        rShX = -0.75 + Math.sin(t * 5.2) * 0.24;
        rElX = -0.38 + Math.cos(t * 5.2) * 0.18;
        lShX = -0.64 + Math.sin(t * 5.2) * 0.2;
        lElX = -0.5;
      } else if (currentTool === 'pressure' || currentTool === 'foam' || currentTool === 'chemical') {
        rShX = -0.82 + Math.sin(t * 42) * 0.015;
        rElX = -0.45;
        lShX = -0.78;
        lElX = -0.65;
        rShZ = Math.sin(t * 3.5) * 0.08;
      } else if (currentTool === 'vacuum') {
        rShX = -0.68 + Math.sin(t * 6.5) * 0.16;
        rElX = -0.4;
        lShX = -0.6 + Math.sin(t * 6.5) * 0.14;
        lElX = -0.48;
      }
    } else if (moving) {
      rShX = -0.32 + -Math.sin(phase) * (sprinting ? 0.36 : 0.18) * stride;
      rElX = sprinting ? -0.78 : -0.48;
    }

    rightArmRig.shoulder.rotation.x = THREE.MathUtils.lerp(rightArmRig.shoulder.rotation.x, rShX, 0.22);
    rightArmRig.shoulder.rotation.z = THREE.MathUtils.lerp(rightArmRig.shoulder.rotation.z, rShZ, 0.22);
    rightArmRig.elbow.rotation.x = THREE.MathUtils.lerp(rightArmRig.elbow.rotation.x, rElX, 0.22);
    leftArmRig.shoulder.rotation.x = THREE.MathUtils.lerp(leftArmRig.shoulder.rotation.x, lShX, 0.22);
    leftArmRig.shoulder.rotation.z = THREE.MathUtils.lerp(leftArmRig.shoulder.rotation.z, lShZ, 0.22);
    leftArmRig.elbow.rotation.x = THREE.MathUtils.lerp(leftArmRig.elbow.rotation.x, lElX, 0.22);
  };

  return {
    root,
    bodyGroup,
    headGroup,
    leftHip: leftLegRig.hip,
    rightHip: rightLegRig.hip,
    leftKnee: leftLegRig.knee,
    rightKnee: rightLegRig.knee,
    leftShoulder: leftArmRig.shoulder,
    rightShoulder: rightArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    rightElbow: rightArmRig.elbow,
    toolMesh,
    setTool,
    setAppearance,
    triggerEmote,
    setWalking,
  };
}

export function createPumpStation(shadowTex: THREE.CanvasTexture): {
  group: THREE.Group;
  gaugeNeedle: THREE.Mesh;
  statusLight: THREE.MeshStandardMaterial;
  valveWheel: THREE.Mesh;
} {
  const group = new THREE.Group();

  // Concrete pad
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.14, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.9 }),
  );
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  group.add(pad);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Sand Filter Tank (composite body + dome + collar)
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0f4c81, roughness: 0.35, metalness: 0.2 });
  const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.85, 20), tankMat);
  tankBody.position.set(-0.55, 0.56, 0);
  tankBody.castShadow = true;
  group.add(tankBody);
  const tankDome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
  tankDome.position.set(-0.55, 0.98, 0);
  tankDome.castShadow = true;
  group.add(tankDome);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 24), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(-0.55, 0.96, 0);
  group.add(collar);

  // Electric Pump Motor
  const motor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.62, 16),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.72 }),
  );
  motor.rotation.z = Math.PI / 2;
  motor.position.set(0.58, 0.42, 0.15);
  motor.castShadow = true;
  group.add(motor);

  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.36, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 }),
  );
  housing.position.set(0.24, 0.32, 0.15);
  housing.castShadow = true;
  group.add(housing);

  // PVC Manifold Pipe (TubeGeometry)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 1.42, 0),
    new THREE.Vector3(-0.15, 1.42, 0),
    new THREE.Vector3(0.24, 1.05, 0.12),
    new THREE.Vector3(0.24, 0.52, 0.15),
  ]);
  const pipe = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 20, 0.065, 10, false),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }),
  );
  pipe.castShadow = true;
  group.add(pipe);

  // Pressure Gauge
  const gaugeDial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
  );
  gaugeDial.rotation.x = Math.PI / 2;
  gaugeDial.position.set(-0.55, 1.48, 0.14);
  group.add(gaugeDial);

  const gaugeNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.09, 0.015),
    new THREE.MeshStandardMaterial({ color: 0xef4444 }),
  );
  gaugeNeedle.position.set(-0.55, 1.48, 0.175);
  group.add(gaugeNeedle);

  // Red Valve Wheel
  const valveWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.35 }),
  );
  valveWheel.position.set(0.24, 1.02, 0.32);
  group.add(valveWheel);

  // Control box on post
  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.25, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 }),
  );
  post.position.set(0.95, 0.68, -0.45);
  group.add(post);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.5, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.4 }),
  );
  box.position.set(0.95, 1.32, -0.45);
  box.castShadow = true;
  group.add(box);

  const statusLight = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.9,
  });
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.02), statusLight);
  led.position.set(0.95, 1.44, -0.33);
  group.add(led);

  return { group, gaugeNeedle, statusLight, valveWheel };
}

export function createPoolRobot(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.24, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.25, metalness: 0.2 }),
  );
  body.position.y = 0.2;
  body.castShadow = true;
  group.add(body);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.14, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22 }),
  );
  canopy.position.set(0, 0.34, 0);
  group.add(canopy);

  const treadGeo = new THREE.BoxGeometry(0.78, 0.16, 0.1);
  const treadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const lTread = new THREE.Mesh(treadGeo, treadMat);
  lTread.position.set(0, 0.1, -0.3);
  group.add(lTread);
  const rTread = new THREE.Mesh(treadGeo, treadMat);
  rTread.position.set(0, 0.1, 0.3);
  group.add(rTread);

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 8, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 }),
  );
  handle.position.set(0, 0.36, 0);
  group.add(handle);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.03, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.1 }),
  );
  strip.position.set(0, 0.35, 0.23);
  group.add(strip);

  return group;
}

export function createPoolLadder(depth: number): THREE.Group {
  const group = new THREE.Group();
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.92 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });

  [-0.28, 0.28].forEach((ox) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ox, -depth + 0.15, 0.18),
      new THREE.Vector3(ox, 0.15, 0.18),
      new THREE.Vector3(ox, 0.72, 0.16),
      new THREE.Vector3(ox, 0.78, -0.18),
      new THREE.Vector3(ox, 0.0, -0.45),
    ]);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.032, 10, false), railMat);
    rail.castShadow = true;
    group.add(rail);
  });

  const steps = Math.max(3, Math.floor(depth / 0.42));
  for (let i = 0; i < steps; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.14), stepMat);
    step.position.set(0, -0.35 - i * 0.42, 0.18);
    group.add(step);
  }
  return group;
}

export function createMediterraneanTree(scale = 1, kind: 'cypress' | 'olive' | 'palm' = 'olive'): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4d3724, roughness: 0.94 });

  if (kind === 'cypress') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 1.8, 9), trunkMat);
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    group.add(trunk);

    const shades = [0x1f3a1d, 0x264622, 0x1a3318, 0x2f542a];
    for (let i = 0; i < 8; i++) {
      const k = i / 7;
      const r = 0.72 * (1 - k * 0.65) + Math.sin(i * 1.9) * 0.06;
      const tuft = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 1),
        new THREE.MeshStandardMaterial({ color: shades[i % shades.length], roughness: 0.9, flatShading: true }),
      );
      tuft.scale.set(0.95, 1.48, 0.95);
      tuft.position.set(Math.sin(i * 2.4) * 0.08, 1.5 + i * 0.72, Math.cos(i * 2.4) * 0.08);
      tuft.castShadow = true;
      tuft.receiveShadow = true;
      group.add(tuft);
    }
  } else if (kind === 'palm') {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.24, 1.9, 0.14),
      new THREE.Vector3(0.42, 4.1, 0.08),
      new THREE.Vector3(0.25, 6.2, -0.14),
    ]);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.17, 10, false), trunkMat);
    trunk.castShadow = true;
    group.add(trunk);

    // Subtle palm bark rings along trunk
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x3b2818, roughness: 0.96 });
    for (let i = 1; i <= 10; i++) {
      const p = curve.getPoint(i / 11);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 10), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(p);
      group.add(ring);
    }

    // Drooping curved multi-segment palm fronds
    const frondColors = [0x2a5425, 0x35642d, 0x22461f];
    const top = curve.getPoint(1);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.18;
      const tierLift = i % 2 === 0 ? 0.85 : 0.25;
      const fCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.45 + tierLift, 1.1),
        new THREE.Vector3(0, 0.15 + tierLift * 0.35, 2.3),
        new THREE.Vector3(0, -0.65, 3.25),
      ]);
      const frondGroup = new THREE.Group();
      frondGroup.position.copy(top);
      frondGroup.rotation.y = a;
      const stem = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 10, 0.035, 6, false), new THREE.MeshStandardMaterial({ color: 0x3a5a2b, roughness: 0.88 }));
      frondGroup.add(stem);

      const leafMat = new THREE.MeshStandardMaterial({ color: frondColors[i % frondColors.length], roughness: 0.8, side: THREE.DoubleSide });
      for (let s = 1; s <= 7; s++) {
        const pt = fCurve.getPoint(s / 8);
        const w = Math.sin((s / 8) * Math.PI) * 0.95;
        const blade = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.28), leafMat);
        blade.position.copy(pt);
        blade.rotation.x = -Math.PI / 2 + 0.38;
        blade.castShadow = true;
        frondGroup.add(blade);
      }
      group.add(frondGroup);
    }
  } else {
    // Gnarled multi-branch olive tree
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 1.75, 10), trunkMat);
    main.position.y = 0.85;
    main.rotation.z = 0.06;
    main.castShadow = true;
    group.add(main);

    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 1.25, 8), trunkMat);
    b1.position.set(-0.35, 1.85, 0.15);
    b1.rotation.z = 0.55;
    group.add(b1);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 8), trunkMat);
    b2.position.set(0.38, 1.9, -0.18);
    b2.rotation.z = -0.5;
    group.add(b2);

    const foliageColors = [0x3d5934, 0x4b6840, 0x2f4929, 0x567048];
    const offsets = [
      [0, 2.75, 0, 1.15],
      [-0.85, 2.35, 0.35, 0.9],
      [0.85, 2.45, -0.25, 0.95],
      [0.2, 3.05, 0.45, 0.85],
      [-0.25, 2.65, -0.65, 0.88],
      [0.45, 2.25, 0.72, 0.78],
    ];
    offsets.forEach(([x, y, z, r], i) => {
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 1),
        new THREE.MeshStandardMaterial({ color: foliageColors[i % foliageColors.length], roughness: 0.88, flatShading: true }),
      );
      crown.position.set(x, y, z);
      crown.scale.set(1.2, 0.82, 1.08);
      crown.castShadow = true;
      crown.receiveShadow = true;
      group.add(crown);
    });
  }

  group.scale.setScalar(scale);
  return group;
}

export function createFlowerPlanter(length = 3.2, withFlowers = true): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x807464, roughness: 0.9 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x2e2116, roughness: 0.98 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(length, 0.56, 0.95), stoneMat);
  box.position.y = 0.28;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(length + 0.14, 0.08, 1.08), new THREE.MeshStandardMaterial({ color: 0x9e907b, roughness: 0.78 }));
  rim.position.y = 0.58;
  g.add(rim);
  const soil = new THREE.Mesh(new THREE.BoxGeometry(length - 0.18, 0.06, 0.76), soilMat);
  soil.position.y = 0.55;
  g.add(soil);

  const count = Math.max(3, Math.floor(length * 1.6));
  const bushColors = [0x2a4d24, 0x365e2e, 0x223e1e];
  const flowerColors = [0x8b5cf6, 0xd946ef, 0xe11d48, 0xf59e0b];
  for (let i = 0; i < count; i++) {
    const px = -length * 0.42 + (i / (count - 1)) * length * 0.84;
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.32 + (i % 2) * 0.08, 1),
      new THREE.MeshStandardMaterial({ color: bushColors[i % bushColors.length], roughness: 0.92 }),
    );
    bush.position.set(px, 0.82, ((i % 2) - 0.5) * 0.14);
    bush.scale.set(1.1, 0.85, 0.95);
    bush.castShadow = true;
    g.add(bush);
    if (withFlowers && i % 2 === 0) {
      for (let f = 0; f < 3; f++) {
        const bloom = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 6, 5),
          new THREE.MeshStandardMaterial({ color: flowerColors[(i + f) % flowerColors.length], roughness: 0.65 }),
        );
        bloom.position.set(px + (f - 1) * 0.14, 1.02 + (f % 2) * 0.08, ((f % 2) - 0.5) * 0.22);
        g.add(bloom);
      }
    }
  }
  return g;
}

export function createBollardLight(): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.42, metalness: 0.72 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.78, 10), postMat);
  post.position.y = 0.39;
  post.castShadow = true;
  g.add(post);
  const bulb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffb347, emissiveIntensity: 1.6 }),
  );
  bulb.position.y = 0.76;
  g.add(bulb);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.05, 10), postMat);
  cap.position.y = 0.85;
  g.add(cap);
  return g;
}

export function createOutdoorShower(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.82 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.09, 1.1), new THREE.MeshStandardMaterial({ color: 0x706a60, roughness: 0.88 }));
  base.position.y = 0.045;
  g.add(base);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.25, 0.12), woodMat);
  board.position.set(0, 1.12, -0.35);
  board.castShadow = true;
  g.add(board);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.15, 8), metalMat);
  pipe.position.set(0, 1.1, -0.25);
  g.add(pipe);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8), metalMat);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 2.15, -0.05);
  g.add(arm);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.04, 14), metalMat);
  head.position.set(0, 2.08, 0.14);
  g.add(head);
  return g;
}

export function createLoungeBar(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x706455, roughness: 0.88 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.35, metalness: 0.12 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.78 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.05, 1.15), stoneMat);
  counter.position.y = 0.525;
  counter.castShadow = true;
  counter.receiveShadow = true;
  g.add(counter);
  const top = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.1, 1.38), topMat);
  top.position.y = 1.08;
  top.castShadow = true;
  g.add(top);
  // Grill hood
  const grill = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.78), metalMat);
  grill.position.set(-1.1, 1.34, -0.05);
  grill.castShadow = true;
  g.add(grill);
  // Bar stools
  [-0.9, 0.2, 1.3].forEach((sx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.74, 8), metalMat);
    leg.position.set(sx, 0.37, 0.96);
    g.add(leg);
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.75 }));
    seat.position.set(sx, 0.76, 0.96);
    g.add(seat);
  });
  return g;
}

export function createBeachCabana(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.82 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xcabfaf, roughness: 0.9, side: THREE.DoubleSide });
  [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([x, z]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.16), woodMat);
    post.position.set(x, 1.45, z);
    post.castShadow = true;
    g.add(post);
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 3.6), clothMat);
  roof.position.y = 2.92;
  roof.castShadow = true;
  g.add(roof);
  // Draped corner curtains
  [[-1.58, 1.2], [1.58, 1.2], [-1.58, -1.2], [1.58, -1.2]].forEach(([x, z]) => {
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.65, 0.55), clothMat);
    curtain.position.set(x, 1.4, z);
    g.add(curtain);
  });
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.36, 2.5), new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.9 }));
  mattress.position.y = 0.42;
  mattress.castShadow = true;
  g.add(mattress);
  return g;
}

export function createDivingTower(): THREE.Group {
  const g = new THREE.Group();
  const concMat = new THREE.MeshStandardMaterial({ color: 0x8b96a3, roughness: 0.86 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.85 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });

  // Main rear pillar
  const col = new THREE.Mesh(new THREE.BoxGeometry(2.4, 7.6, 1.6), concMat);
  col.position.set(0, 3.8, -1.2);
  col.castShadow = true;
  col.receiveShadow = true;
  g.add(col);

  // 3m, 5m, 7.5m platforms
  const levels = [
    { y: 2.6, w: 2.8, l: 4.0, z: 0.6 },
    { y: 4.8, w: 2.8, l: 4.4, z: 0.8 },
    { y: 7.4, w: 3.2, l: 5.0, z: 1.0 },
  ];
  for (const lv of levels) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(lv.w, 0.28, lv.l), concMat);
    slab.position.set(0, lv.y, lv.z);
    slab.castShadow = true;
    g.add(slab);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(lv.w - 0.4, 0.05, lv.l - 0.3), boardMat);
    pad.position.set(0, lv.y + 0.16, lv.z);
    g.add(pad);
    [-lv.w / 2 + 0.08, lv.w / 2 - 0.08].forEach((ox) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, lv.l - 0.6), railMat);
      rail.position.set(ox, lv.y + 0.55, lv.z - 0.25);
      g.add(rail);
    });
  }
  return g;
}

export function createStartingBlock(num: number): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.68), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 }));
  base.position.y = 0.24;
  base.castShadow = true;
  g.add(base);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.72), new THREE.MeshStandardMaterial({ color: num % 2 === 0 ? 0x0284c7 : 0x0f172a, roughness: 0.4 }));
  top.position.set(0, 0.52, 0.04);
  top.rotation.x = 0.1;
  g.add(top);
  return g;
}

export function createSunLounger(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.72 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.9 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 1.95), woodMat);
  frame.position.y = 0.3;
  frame.castShadow = true;
  group.add(frame);

  [[-0.34, -0.78], [0.34, -0.78], [-0.34, 0.78], [0.34, 0.78]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), woodMat);
    leg.position.set(x, 0.15, z);
    group.add(leg);
  });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 1.25), cushionMat);
  seat.position.set(0, 0.38, 0.28);
  seat.castShadow = true;
  group.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.65), cushionMat);
  back.position.set(0, 0.56, -0.58);
  back.rotation.x = 0.55;
  back.castShadow = true;
  group.add(back);

  return group;
}

export function createUmbrella(): THREE.Group {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 }));
  base.position.y = 0.07;
  group.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.55, 10), new THREE.MeshStandardMaterial({ color: 0x785032, roughness: 0.6 }));
  pole.position.y = 1.3;
  pole.castShadow = true;
  group.add(pole);

  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.85 }));
  canopy.position.y = 2.6;
  canopy.castShadow = true;
  group.add(canopy);

  const trim = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.04, 6, 8), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.65 }));
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 2.38;
  group.add(trim);

  return group;
}

export function createDebrisMesh(item: DebrisItem): THREE.Group {
  const g = new THREE.Group();
  if (item.kind === 'leaf') {
    const shade = item.rot % 1.2 < 0.4 ? 0x6f4e22 : item.rot % 1.2 < 0.8 ? 0x8f5b29 : 0x566b2d;
    const mat = new THREE.MeshStandardMaterial({ color: shade, roughness: 0.82, side: THREE.DoubleSide });
    const shape = new THREE.Shape();
    shape.moveTo(-0.32, 0);
    shape.quadraticCurveTo(-0.08, 0.19, 0.3, 0);
    shape.quadraticCurveTo(-0.08, -0.19, -0.32, 0);
    const leaf = new THREE.Mesh(new THREE.ShapeGeometry(shape, 10), mat);
    leaf.rotation.x = -Math.PI / 2;
    g.add(leaf);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.014, 0.02), new THREE.MeshStandardMaterial({ color: 0x3b2a14, roughness: 0.9 }));
    stem.position.set(-0.04, 0.008, 0);
    g.add(stem);
  } else if (item.kind === 'bottle') {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.78, roughness: 0.14, metalness: 0.1 }),
    );
    body.rotation.z = Math.PI / 2;
    g.add(body);
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.088, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 }),
    );
    label.rotation.z = Math.PI / 2;
    g.add(label);
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.072, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.82, roughness: 0.15 }),
    );
    neck.rotation.z = Math.PI / 2;
    neck.position.x = 0.2;
    g.add(neck);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }),
    );
    cap.rotation.z = Math.PI / 2;
    cap.position.x = 0.25;
    g.add(cap);
  } else if (item.kind === 'can') {
    const canColor = item.rot % 2 < 1 ? 0xdc2626 : 0x0ea5e9;
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: canColor, roughness: 0.28, metalness: 0.82 }),
    );
    body.rotation.z = Math.PI / 2;
    g.add(body);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.035, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 }),
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.x = 0.11;
    g.add(rim);
  } else if (item.kind === 'bag') {
    const bagMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.68,
      roughness: 0.42,
      side: THREE.DoubleSide,
    });
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), bagMat);
    puff.scale.set(1.4, 0.32, 1.1);
    g.add(puff);
    const flap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), bagMat);
    flap.position.set(0.18, 0.03, 0.1);
    flap.scale.set(1.2, 0.25, 0.8);
    g.add(flap);
  } else if (item.kind === 'toy') {
    const ringMat = new THREE.MeshStandardMaterial({
      color: item.rot % 2 < 1 ? 0xf97316 : 0xfacc15,
      roughness: 0.25,
      metalness: 0.05,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.085, 10, 18), ringMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.025, 6, 18, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 0.06;
    g.add(stripe);
  } else if (item.kind === 'twig') {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x563922, roughness: 0.94 });
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.035, 0.62, 6), barkMat);
    stick.rotation.z = Math.PI / 2;
    g.add(stick);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.3, 6), barkMat);
    fork.rotation.z = Math.PI / 3;
    fork.rotation.y = 0.6;
    fork.position.set(0.1, 0, 0.1);
    g.add(fork);
  } else {
    // beetle / bug
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.22, metalness: 0.55 }),
    );
    shell.scale.set(1.45, 0.58, 0.92);
    g.add(shell);
  }
  g.scale.setScalar(item.scale);
  g.rotation.y = item.rot;
  return g;
}

export function createLostItemMesh(item: LostItem): THREE.Group {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: item.rarity === 'Epik' ? 0x38bdf8 : 0xfbbf24,
    roughness: 0.18,
    metalness: 0.88,
    emissive: item.rarity === 'Epik' ? 0x0284c7 : 0xd97706,
    emissiveIntensity: 0.35,
  });

  if (item.kind === 'ring') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 10, 18), goldMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  } else if (item.kind === 'coin') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 14), goldMat);
    g.add(coin);
  } else if (item.kind === 'watch') {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 14), goldMat);
    g.add(face);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.48), new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.7 }));
    g.add(strap);
  } else {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), goldMat);
    gem.position.y = 0.08;
    g.add(gem);
  }

  // Subtle beacon ring beneath for readability under drained/murky water
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.34, 18),
    new THREE.MeshBasicMaterial({
      color: item.rarity === 'Epik' ? 0x38bdf8 : 0xfde047,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.02;
  g.add(halo);
  return g;
}

export function createDivingBoard(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 1.5), new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.75 }));
  base.position.set(0, 0.45, -0.5);
  base.castShadow = true;
  g.add(base);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 3.2), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }));
  board.position.set(0, 0.96, 0.85);
  board.castShadow = true;
  g.add(board);
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.85 });
  [-0.36, 0.36].forEach((ox) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 1.6), railMat);
    r.position.set(ox, 1.32, -0.3);
    g.add(r);
  });
  return g;
}

export interface FirstPersonRig {
  root: THREE.Group;
  holder: THREE.Group;
  muzzlePoint: THREE.Vector3;
  setTool: (tool: ToolId, level: number) => void;
  setAppearance: (app: PlayerAppearance) => void;
  update: (t: number, walkRatio: number, usingTool: boolean, swayX: number, swayY: number) => void;
  getMuzzleWorldPos: (target: THREE.Vector3) => THREE.Vector3;
}

/** Expressive two-handed first-person technician viewmodel with inertial sway, equip swing & distinct tool animations */
export function createFirstPersonToolRig(): FirstPersonRig {
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(0.36, -0.31, -0.52);
  holder.scale.setScalar(0.7);
  root.add(holder);

  const toolMount = new THREE.Group();
  holder.add(toolMount);

  const muzzleMarker = new THREE.Object3D();
  muzzleMarker.position.set(0, 0.02, -0.95);
  toolMount.add(muzzleMarker);

  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x162e4c, roughness: 0.68, metalness: 0.08 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.78 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0e6ea8, roughness: 0.66 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd1a279, roughness: 0.62 });
  const watchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.85 });

  // Right sculpted technician forearm + cuffed sleeve + gloved gripping hand
  const rArm = new THREE.Group();
  rArm.position.set(0.06, -0.09, 0.14);
  const rSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 12), sleeveMat);
  rSleeve.rotation.x = Math.PI / 2 - 0.26;
  rSleeve.position.set(0.04, -0.05, 0.2);
  rArm.add(rSleeve);
  const rWrist = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.09, 10), skinMat);
  rWrist.rotation.x = Math.PI / 2 - 0.2;
  rWrist.position.set(0.01, -0.01, 0.03);
  rArm.add(rWrist);
  const rGlove = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.06, 6, 10), gloveMat);
  rGlove.rotation.x = Math.PI / 2;
  rGlove.position.set(-0.02, 0.02, -0.05);
  rArm.add(rGlove);
  holder.add(rArm);

  // Left sculpted supporting hand/arm gripping forward shaft or braced below lance!
  const lArm = new THREE.Group();
  lArm.position.set(-0.34, -0.14, -0.16);
  const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.28, 6, 12), sleeveMat);
  lSleeve.rotation.x = Math.PI / 2 - 0.22;
  lSleeve.rotation.z = -0.35;
  lSleeve.position.set(-0.14, -0.08, 0.28);
  lArm.add(lSleeve);
  const lWrist = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.09, 10), skinMat);
  lWrist.rotation.x = Math.PI / 2 - 0.14;
  lWrist.rotation.z = -0.25;
  lWrist.position.set(-0.04, -0.02, 0.1);
  lArm.add(lWrist);
  // Subtle tactical watch on left wrist
  const watch = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.011, 6, 14), watchMat);
  watch.position.set(-0.045, -0.022, 0.11);
  watch.rotation.y = 0.22;
  lArm.add(watch);
  const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.056, 0.035, 10), cuffMat);
  lCuff.rotation.x = Math.PI / 2 - 0.14;
  lCuff.position.set(-0.015, 0, 0.05);
  lArm.add(lCuff);
  const lGlove = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.065, 6, 10), gloveMat);
  lGlove.rotation.x = Math.PI / 2;
  lGlove.rotation.z = -0.22;
  lGlove.position.set(0.04, 0.02, -0.02);
  lArm.add(lGlove);
  holder.add(lArm);

  let currentTool: ToolId = 'skimmer';
  let equipAnim = 1; // 0 -> 1 smooth draw-up animation when switching tools!
  let bobTime = 0;

  const getTierMaterials = (level: number) => {
    const accentHex =
      level >= 5 ? 0xd9920d : level >= 4 ? 0x0ea5e9 : level >= 3 ? 0xb4620a : level >= 2 ? 0x026aa2 : 0x52606e;
    const metalHex =
      level >= 5 ? 0xd8a62a : level >= 4 ? 0x3b4856 : level >= 3 ? 0xbcc7d2 : 0xa5b1bd;
    const emissiveHex = level >= 5 ? 0xf59e0b : level >= 4 ? 0x0ea5e9 : level >= 3 ? 0x0284c7 : 0x000000;
    const emissiveIntensity = level >= 5 ? 1.25 : level >= 4 ? 0.95 : level >= 3 ? 0.45 : 0;

    return {
      metal: new THREE.MeshStandardMaterial({ color: metalHex, roughness: 0.2, metalness: 0.88 }),
      accent: new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.45 }),
      glow: new THREE.MeshStandardMaterial({
        color: emissiveHex === 0 ? 0x334155 : emissiveHex,
        emissive: emissiveHex,
        emissiveIntensity,
        roughness: 0.2,
      }),
      grip: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }),
    };
  };

  const setTool = (tool: ToolId, level = 1) => {
    currentTool = tool;
    equipAnim = 0;
    while (toolMount.children.length > 0) {
      toolMount.remove(toolMount.children[0]);
    }
    toolMount.add(muzzleMarker);

    const mats = getTierMaterials(level);
    const widthScale = 1 + Math.min(4, level - 1) * 0.1;

    if (tool === 'skimmer') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 1.4, 10), mats.metal);
      pole.rotation.x = Math.PI / 2;
      pole.position.set(0, 0.02, -0.6);
      toolMount.add(pole);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.34 }),
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.02, -1.24);
      toolMount.add(collar);

      const frame = new THREE.Mesh(
        new THREE.TorusGeometry(0.22 * widthScale, 0.02, 8, 22),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.34 }),
      );
      frame.rotation.x = Math.PI / 2;
      frame.position.set(0, 0.02, -1.48);
      toolMount.add(frame);

      const net = new THREE.Mesh(
        new THREE.CircleGeometry(0.21 * widthScale, 14),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72, side: THREE.DoubleSide, wireframe: true }),
      );
      net.rotation.x = Math.PI / 2;
      net.position.set(0, 0.015, -1.48);
      toolMount.add(net);
      muzzleMarker.position.set(0, 0.02, -1.5);
    } else if (tool === 'brush') {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.022, 1.32, 10),
        new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.38 }),
      );
      pole.rotation.x = Math.PI / 2;
      pole.position.set(0, 0.02, -0.56);
      toolMount.add(pole);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.58 * widthScale, 0.08, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.36 }),
      );
      head.position.set(0, 0.01, -1.24);
      toolMount.add(head);

      const bristles = new THREE.Mesh(
        new THREE.BoxGeometry(0.54 * widthScale, 0.1, 0.11),
        new THREE.MeshStandardMaterial({ color: level >= 4 ? 0x6ee7b7 : 0xecfdf5, roughness: 0.92 }),
      );
      bristles.position.set(0, -0.065, -1.24);
      toolMount.add(bristles);

      if (level >= 3) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42 * widthScale, 0.02, 0.03), mats.glow);
        strip.position.set(0, 0.055, -1.24);
        toolMount.add(strip);
      }
      muzzleMarker.position.set(0, -0.04, -1.24);
    } else if (tool === 'sponge') {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.24 * widthScale, 0.11, 0.18 * widthScale),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.96 }),
      );
      pad.position.set(-0.02, 0.01, -0.18);
      toolMount.add(pad);
      const scrubLayer = new THREE.Mesh(
        new THREE.BoxGeometry(0.24 * widthScale, 0.035, 0.18 * widthScale),
        new THREE.MeshStandardMaterial({ color: level >= 3 ? 0x0284c7 : 0x166534, roughness: 0.98 }),
      );
      scrubLayer.position.set(-0.02, -0.06, -0.18);
      toolMount.add(scrubLayer);
      muzzleMarker.position.set(-0.02, 0, -0.35);
    } else if (tool === 'vacuum') {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 1.34, 10),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.34, metalness: 0.6 }),
      );
      pole.rotation.x = Math.PI / 2;
      pole.position.set(0, 0.01, -0.58);
      toolMount.add(pole);

      const hood = new THREE.Mesh(
        new THREE.BoxGeometry(0.52 * widthScale, 0.12, 0.26),
        new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.36 }),
      );
      hood.position.set(0, -0.02, -1.3);
      toolMount.add(hood);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.45 * widthScale, 0.04, 0.14), mats.glow);
      intake.position.set(0, -0.08, -1.3);
      toolMount.add(intake);
      muzzleMarker.position.set(0, -0.04, -1.34);
    } else if (tool === 'pressure' || tool === 'foam' || tool === 'chemical') {
      const bodyColor = tool === 'pressure' ? 0xd97706 : tool === 'foam' ? 0x0284c7 : 0x7c3aed;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.16, 0.34),
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.34, metalness: 0.25 }),
      );
      body.position.set(0, 0.03, -0.14);
      toolMount.add(body);

      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.15, 0.08), mats.grip);
      grip.rotation.x = -0.35;
      grip.position.set(0, -0.07, -0.02);
      toolMount.add(grip);

      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.8, 10), mats.metal);
      lance.rotation.x = Math.PI / 2;
      lance.position.set(0, 0.055, -0.68);
      toolMount.add(lance);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.02, 0.09, 10), mats.accent);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0, 0.055, -1.08);
      toolMount.add(nozzle);

      const tipGlow = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), mats.glow);
      tipGlow.position.set(0, 0.055, -1.12);
      toolMount.add(tipGlow);

      if (level >= 4 && tool === 'pressure') {
        const subLance = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.65, 8), mats.metal);
        subLance.rotation.x = Math.PI / 2;
        subLance.position.set(0, 0.015, -0.62);
        toolMount.add(subLance);
      }
      if (tool === 'foam') {
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.19, 12),
          new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.85, roughness: 0.16 }),
        );
        bottle.position.set(0, -0.09, -0.34);
        toolMount.add(bottle);
      }
      if (tool === 'chemical') {
        const vial = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.19, 12),
          new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 0.55, roughness: 0.2 }),
        );
        vial.position.set(0, -0.08, -0.3);
        toolMount.add(vial);
      }
      muzzleMarker.position.set(0, 0.055, -1.14);
    } else {
      const casing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.22), mats.grip);
      casing.rotation.x = -0.35;
      casing.position.set(0, -0.02, -0.2);
      toolMount.add(casing);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.13, 0.11),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.1 }),
      );
      screen.rotation.x = -Math.PI / 2 - 0.35;
      screen.position.set(0, 0.015, -0.22);
      toolMount.add(screen);
      muzzleMarker.position.set(0, 0.02, -0.35);
    }
  };

  setTool('skimmer', 1);

  const update = (t: number, walkRatio: number, usingTool: boolean, swayX: number, swayY: number) => {
    equipAnim = Math.min(1, equipAnim + 0.065);
    const drawEase = 1 - Math.pow(1 - equipAnim, 3);
    const drawDip = (1 - drawEase) * -0.28;

    bobTime += (walkRatio > 0.05 ? walkRatio * 0.16 : 0.02);
    const moving = walkRatio > 0.05;
    const bobX = moving ? Math.sin(t * 9.2) * 0.026 * walkRatio : Math.sin(t * 1.4) * 0.004;
    const bobY = moving ? Math.abs(Math.cos(t * 9.2)) * 0.028 * walkRatio : Math.sin(t * 2.1) * 0.006;

    // Position left support hand contextually per tool
    const isLongPole = currentTool === 'skimmer' || currentTool === 'brush' || currentTool === 'vacuum';
    const isSprayer = currentTool === 'pressure' || currentTool === 'foam' || currentTool === 'chemical';
    lArm.visible = currentTool !== 'sponge';
    const lTargetX = isLongPole ? -0.04 : isSprayer ? -0.06 : -0.15;
    const lTargetY = isLongPole ? -0.02 : isSprayer ? -0.09 : -0.06;
    const lTargetZ = isLongPole ? -0.32 : isSprayer ? -0.26 : -0.18;
    lArm.position.x = THREE.MathUtils.lerp(lArm.position.x, lTargetX, 0.18);
    lArm.position.y = THREE.MathUtils.lerp(lArm.position.y, lTargetY, 0.18);
    lArm.position.z = THREE.MathUtils.lerp(lArm.position.z, lTargetZ, 0.18);

    // Expressive tool-specific kinetic actions
    let actX = 0;
    let actY = 0;
    let actZ = 0;
    let actRotX = 0;
    let actRotY = 0;
    let actRotZ = 0;
    if (usingTool) {
      if (currentTool === 'brush') {
        actX = Math.sin(t * 17) * 0.085;
        actY = Math.cos(t * 17) * 0.025;
        actZ = Math.sin(t * 8.5) * 0.06;
        actRotX = -0.18 + Math.sin(t * 17) * 0.05;
        actRotZ = Math.cos(t * 17) * 0.06;
      } else if (currentTool === 'sponge') {
        actX = Math.sin(t * 21) * 0.065;
        actY = Math.sin(t * 42) * 0.022;
        actRotZ = Math.sin(t * 21) * 0.18;
        actRotX = -0.16;
      } else if (currentTool === 'skimmer') {
        // Realistic sweeping scoop arc!
        actX = Math.cos(t * 5.6) * 0.095;
        actZ = Math.sin(t * 5.6) * 0.11;
        actRotX = -0.24 + Math.sin(t * 5.6) * 0.14;
        actRotY = Math.cos(t * 5.6) * 0.12;
      } else if (currentTool === 'vacuum') {
        actZ = Math.sin(t * 7.2) * 0.1 + 0.015;
        actX = Math.sin(t * 3.6) * 0.04;
        actRotX = -0.14 + Math.sin(t * 38) * 0.008;
      } else if (currentTool === 'pressure') {
        actZ = 0.042 + Math.sin(t * 52) * 0.009;
        actY = Math.cos(t * 48) * 0.006;
        actRotX = 0.045 + Math.sin(t * 52) * 0.01;
      } else if (currentTool === 'foam') {
        actX = Math.sin(t * 6.5) * 0.07;
        actZ = 0.022;
        actRotY = Math.sin(t * 6.5) * 0.16;
      } else if (currentTool === 'chemical') {
        actX = Math.sin(t * 4.8) * 0.045;
        actZ = 0.018;
        actRotY = Math.sin(t * 4.8) * 0.09;
      } else if (currentTool === 'robot') {
        lArm.position.y += Math.sin(t * 14) * 0.014;
      }
    }

    // Smooth inertial sway + walk bob + equip draw + action offset (kept cleanly above HUD dock)
    holder.position.x = THREE.MathUtils.lerp(holder.position.x, 0.3 + bobX + actX + swayX * 0.07, 0.22);
    holder.position.y = THREE.MathUtils.lerp(holder.position.y, -0.25 + bobY + actY + drawDip + swayY * 0.07, 0.22);
    holder.position.z = THREE.MathUtils.lerp(holder.position.z, -0.45 + actZ, 0.25);

    toolMount.rotation.x = THREE.MathUtils.lerp(toolMount.rotation.x, actRotX + (1 - drawEase) * -0.55, 0.22);
    toolMount.rotation.y = THREE.MathUtils.lerp(toolMount.rotation.y, actRotY + swayX * 0.16, 0.2);
    toolMount.rotation.z = THREE.MathUtils.lerp(toolMount.rotation.z, actRotZ + swayX * -0.1, 0.2);
  };

  const getMuzzleWorldPos = (target: THREE.Vector3) => {
    muzzleMarker.getWorldPosition(target);
    return target;
  };

  const setAppearance = (app: PlayerAppearance) => {
    sleeveMat.color.set(app.shirtColor);
    skinMat.color.set(app.skinColor);
    cuffMat.color.set(app.pantsColor);
  };

  return {
    root,
    holder,
    muzzlePoint: new THREE.Vector3(),
    setTool,
    setAppearance,
    update,
    getMuzzleWorldPos,
  };
}

/** Realistic symmetric pitched gable roof with overhang eaves, ridge cap, gutters & side gable fills */
export function createPitchedMediterraneanRoof(
  spanX: number,
  spanZ: number,
  rise: number,
  roofMat: THREE.Material,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  ironMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const halfZ = spanZ * 0.5;
  const slopeLen = Math.hypot(halfZ + 0.55, rise);
  const angle = Math.atan2(rise, halfZ + 0.55);

  // Two clean symmetric tiled roof planes
  [-1, 1].forEach((side) => {
    const plane = new THREE.Mesh(new THREE.BoxGeometry(spanX + 1.0, 0.24, slopeLen), roofMat);
    plane.position.set(0, rise * 0.5, side * (halfZ * 0.5 + 0.14));
    plane.rotation.x = side * angle;
    plane.castShadow = true;
    plane.receiveShadow = true;
    g.add(plane);

    // Rain gutter running along eave edge
    const gutter = new THREE.Mesh(new THREE.BoxGeometry(spanX + 1.08, 0.12, 0.14), ironMat);
    gutter.position.set(0, 0.04, side * (halfZ + 0.48));
    g.add(gutter);
  });

  // Clean triangular stucco gable walls sealing left & right sides
  const tri = new THREE.Shape();
  tri.moveTo(-halfZ, 0);
  tri.lineTo(halfZ, 0);
  tri.lineTo(0, rise - 0.06);
  tri.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.35, bevelEnabled: false });
  [-spanX * 0.5, spanX * 0.5 - 0.35].forEach((gx) => {
    const gable = new THREE.Mesh(gableGeo, wallMat);
    gable.rotation.y = Math.PI / 2;
    gable.position.set(gx + 0.35, 0, 0);
    gable.castShadow = true;
    gable.receiveShadow = true;
    g.add(gable);
  });

  // Terracotta ridge cap beam across apex
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, spanX + 1.12, 10), roofMat);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, rise + 0.06, 0);
  ridge.castShadow = true;
  g.add(ridge);

  // Horizontal eave fascia base trim
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(spanX + 0.88, 0.24, spanZ + 0.82), trimMat);
  fascia.position.set(0, 0, 0);
  g.add(fascia);

  return g;
}

/** Twin recycling bin station (Blue = Plastic, Green = Organic) with pulsing readiness beacon */
export function createRecyclingStation(): { group: THREE.Group; beacon: THREE.Mesh } {
  const group = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.1, 1.45),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }),
  );
  pad.position.y = 0.05;
  pad.receiveShadow = true;
  group.add(pad);

  const makeBin = (x: number, color: number, lidColor: number) => {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 1.15, 0.78),
      new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.12 }),
    );
    body.position.set(x, 0.65, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.16, 0.86),
      new THREE.MeshStandardMaterial({ color: lidColor, roughness: 0.36 }),
    );
    lid.position.set(x, 1.28, 0);
    lid.castShadow = true;
    group.add(lid);

    // Front emblem strip
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.26, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
    );
    stripe.position.set(x, 0.78, 0.4);
    group.add(stripe);
  };

  makeBin(-0.56, 0x0284c7, 0x0ea5e9); // Plastik (Mavi)
  makeBin(0.56, 0x15803d, 0x22c55e);  // Organik (Yeşil)

  // Floating emerald recycle beacon
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  beacon.position.set(0, 2.05, 0);
  group.add(beacon);

  return { group, beacon };
}

/** Detailed 3D classic off-road SUV parked in the detailing wash bay */
export function createWashableCarModel(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.28, metalness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.3 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85, transparent: true, opacity: 0.86 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.92 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 5.4), bodyMat);
  chassis.userData.washableAsset = true;
  chassis.position.set(0, 1.05, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.95, 3.0), bodyMat);
  cabin.userData.washableAsset = true;
  cabin.position.set(0, 1.88, -0.3);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  g.add(cabin);

  // Windshields & side windows
  const fGlass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.08), glassMat);
  fGlass.position.set(0, 1.88, 1.21);
  g.add(fGlass);
  const bGlass = fGlass.clone();
  bGlass.position.z = -1.81;
  g.add(bGlass);
  [-1.19, 1.19].forEach((sx) => {
    const sGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 2.5), glassMat);
    sGlass.position.set(sx, 1.9, -0.3);
    g.add(sGlass);
  });

  // Bumpers, grill & headlights
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.34, 0.32), trimMat);
  fBumper.position.set(0, 0.72, 2.75);
  g.add(fBumper);
  const bBumper = fBumper.clone();
  bBumper.position.z = -2.75;
  g.add(bBumper);
  [-0.86, 0.86].forEach((hx) => {
    const light = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.9 }),
    );
    light.rotation.x = Math.PI / 2;
    light.position.set(hx, 1.12, 2.71);
    g.add(light);
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.22, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.7 }),
    );
    tail.position.set(hx, 1.15, -2.71);
    g.add(tail);
  });

  // Roof rack
  [-0.9, 0.9].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.7), chromeMat);
    rail.position.set(rx, 2.44, -0.3);
    g.add(rail);
  });

  // 4 chunky off-road wheels with chrome rims
  [[-1.32, 1.72], [1.32, 1.72], [-1.32, -1.72], [1.32, -1.72]].forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.36, 18), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.56, wz);
    wheel.castShadow = true;
    g.add(wheel);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.39, 12), chromeMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.56, wz);
    g.add(rim);
  });

  return g;
}

/** Detailed 3D retro camper van with striped awning & rooftop AC unit */
export function createWashableCamperModel(): THREE.Group {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.45, metalness: 0.12 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.92 });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.78 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.95, 2.55, 6.8), shellMat);
  body.userData.washableAsset = true;
  body.position.set(0, 1.85, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Retro amber accent stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.01, 0.42, 6.84), stripeMat);
  stripe.userData.washableAsset = true;
  stripe.position.set(0, 1.38, 0);
  g.add(stripe);

  // Front cab nose & windshield
  const nose = new THREE.Mesh(new THREE.BoxGeometry(2.86, 1.1, 1.4), shellMat);
  nose.userData.washableAsset = true;
  nose.position.set(0, 1.25, 3.8);
  nose.castShadow = true;
  g.add(nose);
  const fGlass = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.08), glassMat);
  fGlass.position.set(0, 2.38, 3.43);
  g.add(fGlass);

  // Side camper windows & door
  [-1.49, 1.49].forEach((sx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 1.65), glassMat);
    win.position.set(sx, 2.25, -1.2);
    g.add(win);
  });
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.95), trimMat);
  door.position.set(1.48, 1.58, 1.15);
  g.add(door);

  // Awning canopy extending out right side
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 4.4), awningMat);
  awning.position.set(2.52, 2.82, -0.4);
  awning.rotation.z = -0.18;
  awning.castShadow = true;
  g.add(awning);
  [-2.35, 1.55].forEach((az) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.55, 8), trimMat);
    pole.position.set(3.48, 1.28, az);
    g.add(pole);
  });

  // Rooftop AC unit & solar panel
  const ac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 1.15), trimMat);
  ac.position.set(0, 3.3, -1.1);
  g.add(ac);
  const solar = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.06, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.75 }),
  );
  solar.position.set(0, 3.16, 1.35);
  g.add(solar);

  // Wheels
  [[-1.48, 2.4], [1.48, 2.4], [-1.48, -2.15], [1.48, -2.15]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.34, 16), tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.54, wz);
    w.castShadow = true;
    g.add(w);
  });

  return g;
}

