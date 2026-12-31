import * as THREE from 'three';

export interface PlayerRig {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  head: THREE.Group;
  updateAnimation: (dt: number, speed: number, isGrounded: boolean) => void;
}

/**
 * Stylized freshman character (Mingdao-inspired clean navy/white uniform + backpack).
 */
export function createPlayerRig(): PlayerRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: '#ffd9bc', roughness: 0.75 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#2b2833', roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
  const blazerMat = new THREE.MeshStandardMaterial({ color: '#1e3557', roughness: 0.65 });
  const tieMat = new THREE.MeshStandardMaterial({ color: '#c43e34', roughness: 0.6 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#253142', roughness: 0.8 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.6 });
  const bagMat = new THREE.MeshStandardMaterial({ color: '#2e6da4', roughness: 0.65 });

  // Ground contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.65, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);

  // Legs
  const legGeo = new THREE.CapsuleGeometry(0.14, 0.56, 6, 12);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.18, 0.45, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.18, 0.45, 0);
  rightLeg.castShadow = true;
  root.add(rightLeg);

  const shoeGeo = new THREE.BoxGeometry(0.24, 0.14, 0.36);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(0, -0.36, -0.05);
  leftLeg.add(leftShoe);
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0, -0.36, -0.05);
  rightLeg.add(rightShoe);

  // Torso (uniform blazer + white shirt V + red tie)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.42), blazerMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  root.add(torso);

  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.05), shirtMat);
  shirtFront.position.set(0, 1.38, -0.2);
  root.add(shirtFront);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.06), tieMat);
  tie.position.set(0, 1.32, -0.22);
  root.add(tie);

  // Backpack
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.24), bagMat);
  bag.position.set(0, 1.2, 0.3);
  bag.castShadow = true;
  root.add(bag);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.11, 0.48, 6, 10);
  const leftArm = new THREE.Mesh(armGeo, blazerMat);
  leftArm.position.set(-0.46, 1.22, 0);
  leftArm.castShadow = true;
  root.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, blazerMat);
  rightArm.position.set(0.46, 1.22, 0);
  rightArm.castShadow = true;
  root.add(rightArm);

  // Hands
  const handGeo = new THREE.SphereGeometry(0.1, 10, 10);
  const leftHand = new THREE.Mesh(handGeo, skinMat);
  leftHand.position.y = -0.32;
  leftArm.add(leftHand);
  const rightHand = new THREE.Mesh(handGeo, skinMat);
  rightHand.position.y = -0.32;
  rightArm.add(rightHand);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.9, 0);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 18), skinMat);
  face.castShadow = true;
  head.add(face);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.345, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCap.position.y = 0.03;
  hairCap.castShadow = true;
  head.add(hairCap);

  // Eyes facing -Z (forward)
  const eyeGeo = new THREE.SphereGeometry(0.038, 10, 10);
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.11, -0.02, -0.29);
  head.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.11, -0.02, -0.29);
  head.add(eyeR);

  root.add(head);

  let phase = 0;
  const updateAnimation = (dt: number, speed: number, isGrounded: boolean) => {
    if (speed > 0.2 && isGrounded) {
      phase += dt * (4.2 + speed * 0.55);
      const swing = Math.min(0.85, speed * 0.075);
      leftLeg.rotation.x = Math.sin(phase) * swing;
      rightLeg.rotation.x = -Math.sin(phase) * swing;
      leftArm.rotation.x = -Math.sin(phase) * swing * 0.9;
      rightArm.rotation.x = Math.sin(phase) * swing * 0.9;
      head.position.y = 1.9 + Math.abs(Math.sin(phase * 2)) * 0.04;
    } else if (!isGrounded) {
      leftLeg.rotation.x = 0.3;
      rightLeg.rotation.x = -0.35;
      leftArm.rotation.x = -0.5;
      rightArm.rotation.x = -0.5;
    } else {
      phase += dt * 1.8;
      leftLeg.rotation.x *= 0.82;
      rightLeg.rotation.x *= 0.82;
      leftArm.rotation.x *= 0.82;
      rightArm.rotation.x *= 0.82;
      head.position.y = 1.9 + Math.sin(phase) * 0.015;
    }
  };

  return { root, leftLeg, rightLeg, leftArm, rightArm, head, updateAnimation };
}
