import * as THREE from 'three';
import { createTopping, createToppingMaterials, createCheeseShred, createCheeseMaterials } from './ingredients.js';
import { fillSauceContainer, createContainer } from './containers.js';

/**
 * Retratos dos ingredientes para o computador, renderizados com os mesmos modelos
 * que aparecem na pizza. São gerados uma vez e viram imagens comuns.
 */
const SIZE = 160;
const GOLDEN = 2.399963;

function pile(create, count, spread, lift) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const piece = create();
    const distance = spread * Math.sqrt((i + .3) / count);
    piece.rotation.set(Math.sin(i * 2.1) * .25, i * 1.7, Math.cos(i * 1.3) * .25);
    piece.geometry.computeBoundingBox();
    const center = piece.geometry.boundingBox.getCenter(new THREE.Vector3()).multiply(piece.scale).applyEuler(piece.rotation);
    piece.position.set(Math.cos(i * GOLDEN) * distance, (1 - i / count) * lift * .3 + (i % 3) * lift * .25, Math.sin(i * GOLDEN) * distance).sub(center);
    group.add(piece);
  }
  return group;
}

export function ingredientThumbnails() {
  const images = {};
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x705848, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(.5, 1, .7);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, .01, 10);

    const toppings = createToppingMaterials();
    const cheese = createCheeseMaterials();
    const models = {};
    for (const type of ['pepperoni', 'calabresa', 'mushroom', 'olive', 'pepper', 'bacon']) {
      models[type] = () => pile(() => createTopping(type, toppings), 7, .065, .02);
    }
    models.cheese = () => pile(() => createCheeseShred(cheese), 90, .07, .035);
    models.sauce = () => {
      const bowl = createContainer(.11, .07);
      fillSauceContainer(bowl, new THREE.MeshStandardMaterial({ color: 0xb92a1b, roughness: .3 }), .11, .07);
      return bowl;
    };

    for (const [id, build] of Object.entries(models)) {
      const model = build();
      scene.add(model);
      const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
      const distance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * .92;
      camera.position.copy(sphere.center).add(new THREE.Vector3(0, .82, .58).normalize().multiplyScalar(distance));
      camera.lookAt(sphere.center);
      renderer.render(scene, camera);
      images[id] = renderer.domElement.toDataURL('image/png');
      scene.remove(model);
    }
  } catch (error) {
    console.warn('Não foi possível gerar os retratos dos ingredientes:', error);
  }
  renderer?.dispose();
  renderer?.forceContextLoss();
  return images;
}
