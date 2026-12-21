// XTS 3D view for the XTS demo HMI page.
// Track and movers are Fusion exports (models/). track_path.json holds, for every mm of XTS position
// (0 .. 1499), the point on the guide-rail centre line and the travel direction; it was derived from the rails
// of Track.obj, with position 0 at the start of the feed straight (AT2002, at the back). The movers are placed
// live from the PLC (read through the parent TwinCAT HMI page) and extrapolated with their velocity between
// PLC updates. Without a parent HMI the page runs a simulation.
import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { OBJLoader } from './lib/OBJLoader.js';
import { MTLLoader } from './lib/MTLLoader.js';

// ------------------------------------------------------------------ configuration
const CONFIG = {
	trackLength: 1500,			// mm
	direction: 1,				// 1 or -1: flips the travel direction if the 3D view runs the wrong way
	zeroShift: 0,				// mm: shifts XTS position 0 along the track if it does not match
	pollMs: 100,				// PLC read interval
	simulationRingSpeed: 300,	// mm/s, ring speed in the simulation (egg rig)
	symbolRoot: 'ADS.PLC1.GVL_Xts.stHmi',
	trackModel: { obj: 'Track.obj', mtl: 'Track.mtl' },
	moverModel: { obj: '0000010041_AT9014-0055-0550.obj', mtl: '0000010041_AT9014-0055-0550.mtl' },
	paddleModel: { obj: 'Paddle.obj' },
	// Mover export frame (AT9014): x up (top plate at x = 35, encoder plate at x = 18.1 .. 19.3 lies flat on the
	// module top), y radial (+ outward; the encoder plate at -y points inward), z along the track.
	// Placement of the mover origin relative to the rail centre line: normal = mm outward, up = world height mm.
	moverOffset: { normal: -5, up: 19.9 },
	// Paddle export frame = mover frame with the axes swapped: paddle z = mover x (up), paddle y = mover y,
	// paddle x = along the track. Its bracket underside (z = 33.9) sits on the mover top plate (x = 35.0).
	paddleLift: 1.1,	// mm, paddle z 33.9 -> mover x 35.0
	trackTopHeight: 38,	// mm, world height of the module top surface (model X = -38, track flipped)
	// tooling on all four movers ('paddle', 'ballholder', 'eggweb'; 'egg' = the older egg rig) and the object ('none', 'dummyegg', 'egg',
	// 'tennisball', 'softball'):
	// live from the PLC (tooling / object selection); ?tooling=egg&object=tennisball for the simulation preview
	tooling: new URLSearchParams(location.search).get('tooling') || 'paddle',
	object: new URLSearchParams(location.search).get('object') || 'none',
	objectSize: Number(new URLSearchParams(location.search).get('size')) || 0,	// mm along the track (PLC); 0 = model size
	// object of each gap (Movers 1-2, Movers 3-4, and Movers 2-3 of a train) and its size, live from the PLC; the
	// simulation uses object / objectSize for the two pairs and nothing in the middle
	pairObject: [null, null, null],
	pairObjectSize: [null, null, null],
	softBallColor: 0xF57C00,
	objectHeight: 150,		// mm, object centre between two paddles (world height)
	tennisBallRadius: 35,		// T-Ball export: 70 mm
	// ball holder with rotating cups: base plate, two cups and a guide arm in the assembly's frame (x along the
	// track, y radial, z up); converted to the mover frame (x up, y radial, z along) with
	// mover = (z - 615.5, y - 73.8, -(x - 44.4)). The cups sit on a crossbar that turns on a vertical mast over the
	// mover centre (cup axis 108 mm above it, cup openings 42.5 mm ahead / 40.4 mm behind). A guide arm turns the
	// crossbar: its disc rides the guide rail 'arm' mm from the mast, behind the leaders (Mover 1, 3: 'Track Guide')
	// and ahead of the followers (Mover 2, 4: 'Track Guide Inverse'), so in the curves the cups of a pair turn
	// toward each other. 'contact' = where a ball touches the cup, mm from the mast.
	ballHolderModel: { obj: 'Ball Assy.obj', mtl: 'Ball Assy.mtl', fixed: ['Mover BasePlate'],
		turning: ['Ball Cup', 'Ball Cup (1)'], guides: ['Track Guide', 'Track Guide Inverse'], arm: 60, contact: 29 },
	ballModel: { obj: 'T-Ball.obj', mtl: 'T-Ball.mtl' },
	ballHolderObject: { up: 108, radial: -0.7 },	// ball centre in the mover frame (up, radial), mm
	// egg rig: a mast on each mover top plate, a 3-section horizontal spring pin at the top, aimed at the egg,
	// which sits upright in the middle of the track, clamped at its equator. Sizes in mm.
	egg: {
		height: 400,				// egg centre above the track top
		pivotInside: 33,			// pin pivot inside the rail line (shortest reach must stay >= 113 mm collapsed pin)
		mastRadius: 6,				// carbon tube 12 x 10
		moverTop: 55,				// mover top plate above the track top (holder up 19.9 + mover x 35)
		sectionLength: 113,			// each telescope section
		sectionRadii: [4.76, 4.37, 3.97],	// 3/8", 11/32", 5/16" tubes
		tipRadius: 6,				// rubber cap
		eggRadius: 22.5, eggHalfHeight: 28.5,	// 45 x 57 mm egg, upright
	},
	pairColors: [0x2EA3F2, 0x2EA3F2, 0x0F766E, 0x0F766E],	// pair 1+2 accent blue, pair 3+4 teal
	offColor: 0x9AA7B4,
	errorColor: 0xC62828,
};

// ------------------------------------------------------------------ scene
const host = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xF4F6F8);
const camera = new THREE.PerspectiveCamera(38, 1, 10, 20000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
function resetView() {
	// iso view from the front left corner (45 deg around, 35 deg down); further out and higher with the egg rig
	const egg = CONFIG.tooling === 'egg' || CONFIG.tooling === 'eggweb';
	const distance = egg ? 1450 : 1180, elevation = 35 * Math.PI / 180, azimuth = -135 * Math.PI / 180;
	controls.target.set(0, egg ? 180 : -20, 0);
	camera.position.set(controls.target.x + distance * Math.cos(elevation) * Math.cos(azimuth),
		controls.target.y + distance * Math.sin(elevation), controls.target.z + distance * Math.cos(elevation) * Math.sin(azimuth));
	controls.update();
}
resetView();
renderer.domElement.addEventListener('dblclick', resetView);
controls.minDistance = 250;
controls.maxDistance = 4500;

// ------------------------------------------------------------------ view buttons (no mouse or touch gestures needed)
// Hold a button to keep moving: rotate around the target, move (pan) the view, zoom; 'Iso' resets the view.
const NAV_SPEED = { rotate: 1.2, pan: 0.7, zoom: 1.9 };	// rad/s, view distances per s, zoom factor per s
let navAction = null;
const navOffset = new THREE.Vector3(), navSpherical = new THREE.Spherical(), navRight = new THREE.Vector3(),
	navUp = new THREE.Vector3();
function navStep(dt) {
	if (!navAction) return;
	const [kind, dx, dy] = navAction;
	navOffset.copy(camera.position).sub(controls.target);
	if (kind === 'rotate') {
		navSpherical.setFromVector3(navOffset);
		navSpherical.theta += dx * NAV_SPEED.rotate * dt;
		navSpherical.phi = Math.min(Math.max(navSpherical.phi - dy * NAV_SPEED.rotate * dt, 0.08), Math.PI / 2 - 0.02);
		navOffset.setFromSpherical(navSpherical);
		camera.position.copy(controls.target).add(navOffset);
	} else if (kind === 'pan') {
		const step = navOffset.length() * NAV_SPEED.pan * dt;
		camera.updateMatrix();
		navRight.setFromMatrixColumn(camera.matrix, 0).multiplyScalar(dx * step);
		navUp.setFromMatrixColumn(camera.matrix, 1).multiplyScalar(dy * step);
		camera.position.add(navRight).add(navUp);
		controls.target.add(navRight).add(navUp);
	} else if (kind === 'zoom') {
		const length = Math.min(Math.max(navOffset.length() * Math.pow(NAV_SPEED.zoom, -dx * dt), controls.minDistance),
			controls.maxDistance);
		camera.position.copy(controls.target).add(navOffset.setLength(length));
	}
	camera.lookAt(controls.target);
}
document.querySelectorAll('#nav [data-nav]').forEach((button) => {
	const action = button.dataset.nav.split(',');
	const start = (event) => {
		event.preventDefault();
		if (action[0] === 'iso') { resetView(); return; }
		navAction = [action[0], Number(action[1]), Number(action[2] || 0)];
		button.classList.add('on');
		try { button.setPointerCapture(event.pointerId); } catch (e) { /* synthetic or ended pointer */ }
	};
	const stop = () => { navAction = null; button.classList.remove('on'); };
	button.addEventListener('pointerdown', start);
	['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, stop));
	button.addEventListener('contextmenu', (event) => event.preventDefault());
});
const navToggle = document.getElementById('navToggle');
if (navToggle) navToggle.addEventListener('click', () => document.getElementById('nav').classList.toggle('closed'));

scene.add(new THREE.HemisphereLight(0xffffff, 0xC9D1DA, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-500, 1300, -700);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 700, bottom: -700, near: 100, far: 4000 });
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1800), new THREE.MeshStandardMaterial({ color: 0xE6EBF0, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -300;
floor.receiveShadow = true;
scene.add(floor);

const loading = document.getElementById('hint');
const status = (text) => { if (loading) loading.textContent = text; };
status('Loading the track model ...');

// model frame of the track export: X points DOWN (connectors and LEDs underneath), track in the Y-Z plane
// -> world (x, y, z) = (-Z, -X, Y): a proper rotation, the feed straight (model +Y) stays at the back (+z)
const TRACK_TO_WORLD = new THREE.Matrix4().set(0, 0, -1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);

function loadObj(spec) {
	return new Promise((resolve, reject) => {
		const loadGeometry = (materials) => {
			const loader = new OBJLoader();
			if (materials) loader.setMaterials(materials);
			loader.load(`./models/${spec.obj}`, resolve, undefined, reject);
		};
		if (spec.mtl) {
			new MTLLoader().load(`./models/${spec.mtl}`, (materials) => { materials.preload(); loadGeometry(materials); },
				undefined, () => loadGeometry(null));
		} else {
			loadGeometry(null);
		}
	});
}

function prepare(object) {
	object.traverse((child) => {
		if (child.isMesh) {
			child.castShadow = true;
			child.receiveShadow = true;
			const materials = Array.isArray(child.material) ? child.material : [child.material];
			child.material = materials.map((m) => new THREE.MeshStandardMaterial({
				color: m && m.color ? m.color : new THREE.Color(0xBFC5CA), roughness: 0.55, metalness: 0.25 }));
			if (child.material.length === 1) child.material = child.material[0];
		}
	});
	return object;
}

// ------------------------------------------------------------------ track path (from track_path.json)
let path = null;
let moverSide = 1;		// +1 when the mover group's local z points outward (set in loadScene)
function poseAt(position) {
	const length = CONFIG.trackLength;
	const s = ((CONFIG.direction * position + CONFIG.zeroShift) % length + length) % length;
	const i = Math.floor(s), f = s - i;
	const a = path[i % path.length], b = path[(i + 1) % path.length];
	let heading = CONFIG.direction > 0 ? a[2] : a[2] + Math.PI;
	return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, heading };
}

// ------------------------------------------------------------------ movers
function label(text) {
	const canvas = document.createElement('canvas');
	canvas.width = 128; canvas.height = 128;
	const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
	sprite.scale.set(46, 46, 1);
	sprite.userData = { canvas, text, color: '' };
	return sprite;
}
function paintLabel(sprite, colorHex) {
	const css = '#' + colorHex.toString(16).padStart(6, '0');
	if (sprite.userData.color === css) return;
	const ctx = sprite.userData.canvas.getContext('2d');
	ctx.clearRect(0, 0, 128, 128);
	ctx.fillStyle = css;
	ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = '#FFFFFF';
	ctx.font = 'bold 72px Inter, Segoe UI, Arial';
	ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
	ctx.fillText(sprite.userData.text, 64, 68);
	sprite.material.map.needsUpdate = true;
	sprite.userData.color = css;
}

const movers = [];
for (let index = 0; index < 4; index++) {
	const group = new THREE.Group();
	const holder = new THREE.Group();		// mover + paddle in the mover's own frame (set in loadScene)
	group.add(holder);
	const tag = label(String(index + 1));
	tag.position.set(0, 250, 0);
	group.add(tag);
	const forceRing = new THREE.Mesh(new THREE.TorusGeometry(52, 4, 8, 40), new THREE.MeshBasicMaterial({ color: 0xD97706 }));
	forceRing.rotation.x = Math.PI / 2;
	forceRing.position.set(0, 210, 0);
	forceRing.visible = false;
	group.add(forceRing);
	group.visible = false;
	scene.add(group);
	movers.push({ group, holder, tag, forceRing, paddleMaterial: null, position: index * 375, velocity: 0,
		enabled: false, error: false, forceFollow: false, stamp: performance.now() });
}

async function loadScene() {
	const response = await fetch('./track_path.json');
	const pathData = await response.json();
	// track_path.json is in the unflipped frame (x = model Z, z = model Y): mirror x for the flipped track
	path = pathData.points.map(([x, z, heading]) => [-x, z, Math.PI - heading]);
	const centre = pathData.trackModelCentre;		// rail centre in model Z / Y

	const track = prepare(await loadObj(CONFIG.trackModel));
	track.traverse((child) => { if (child.isMesh) child.geometry.applyMatrix4(TRACK_TO_WORLD); });
	track.position.set(centre[0], 0, -centre[1]);
	scene.add(track);

	// The mover group turns with the track (local x = travel, y = up, z = travel x up). Whether local z points
	// outward depends on the travel direction: side = +1 when it does, -1 when it points inward.
	const probe = poseAt(125);
	const travel = new THREE.Vector3(Math.cos(probe.heading), 0, Math.sin(probe.heading));
	const localZ = new THREE.Vector3().crossVectors(travel, new THREE.Vector3(0, 1, 0));
	const outward = new THREE.Vector3(probe.x, 0, probe.z).normalize();
	const side = Math.sign(localZ.dot(outward)) || 1;
	moverSide = side;
	// mover frame (x up, y outward, z along the track) in the group frame, a proper rotation for either side
	const moverBasis = new THREE.Matrix4().makeBasis(
		new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, side), new THREE.Vector3(side, 0, 0));
	// paddle frame in the mover frame: paddle z -> mover x (up), paddle y -> mover y, paddle x -> -mover z
	const paddleBasis = new THREE.Matrix4().makeBasis(
		new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
	movers.forEach((mover) => {
		mover.holder.position.set(0, CONFIG.moverOffset.up, side * CONFIG.moverOffset.normal);
		mover.holder.quaternion.setFromRotationMatrix(moverBasis);
	});

	// position 0 marker
	const zero = poseAt(0);
	const marker = new THREE.Mesh(new THREE.ConeGeometry(9, 24, 16), new THREE.MeshStandardMaterial({ color: 0xD97706 }));
	marker.position.set(zero.x, CONFIG.trackTopHeight + 40, zero.z);
	marker.rotation.x = Math.PI;
	scene.add(marker);
	buildZeroLabel(zero);

	status('Loading the mover model ...');
	const moverTemplate = prepare(await loadObj(CONFIG.moverModel));
	const paddleTemplate = prepare(await loadObj(CONFIG.paddleModel));
	movers.forEach((mover, index) => {
		mover.holder.add(moverTemplate.clone());
		const paddle = paddleTemplate.clone();
		mover.paddleMaterial = new THREE.MeshStandardMaterial({ color: CONFIG.pairColors[index], roughness: 0.6 });
		paddle.traverse((child) => { if (child.isMesh) child.material = mover.paddleMaterial; });
		const paddleHolder = new THREE.Group();
		paddleHolder.quaternion.setFromRotationMatrix(paddleBasis);
		paddleHolder.position.set(CONFIG.paddleLift, 0, 0);	// along mover x (up)
		paddleHolder.add(paddle);
		paddleHolder.userData.isPaddle = true;
		mover.holder.add(paddleHolder);
		mover.group.visible = true;
	});
	status('Loading the ball holder ...');
	const assyToMover = new THREE.Matrix4().set(0, 0, 1, -615.5, 0, 1, 0, -73.8, -1, 0, 0, 44.4, 0, 0, 0, 1);
	const assy = prepare(await loadObj(CONFIG.ballHolderModel));
	// the turning parts (cups, guide arm) go into a group on the mast axis: mover y = radial, z = 0
	const holderModel = CONFIG.ballHolderModel, mastRadial = CONFIG.ballHolderObject.radial;
	const toMast = new THREE.Matrix4().makeTranslation(0, -mastRadial, 0);
	const holderParts = {};
	assy.traverse((child) => {
		if (child.isMesh) holderParts[child.name] = { geometry: child.geometry.clone().applyMatrix4(assyToMover), material: child.material };
	});
	const holderMesh = (name, turning) => {
		const part = holderParts[name];
		if (!part) return null;
		const mesh = new THREE.Mesh(turning ? part.geometry.clone().applyMatrix4(toMast) : part.geometry, part.material);
		mesh.castShadow = mesh.receiveShadow = true;
		return mesh;
	};
	movers.forEach((mover, index) => {
		const ballHolder = new THREE.Group();
		holderModel.fixed.forEach((name) => { const mesh = holderMesh(name, false); if (mesh) ballHolder.add(mesh); });
		const cupPivot = new THREE.Group();
		cupPivot.position.set(0, mastRadial, 0);
		[...holderModel.turning, holderModel.guides[index % 2]].forEach((name) => {
			const mesh = holderMesh(name, true);
			if (mesh) cupPivot.add(mesh);
		});
		ballHolder.add(cupPivot);
		mover.cupPivot = cupPivot;
		ballHolder.userData.isBallHolder = true;
		ballHolder.visible = false;
		mover.holder.add(ballHolder);
	});
	const ballObject = prepare(await loadObj(CONFIG.ballModel));
	let ballGeometry = null, ballMaterial = null;
	ballObject.traverse((child) => {
		if (child.isMesh && !ballGeometry) {
			ballGeometry = child.geometry.clone();
			ballGeometry.computeBoundingBox();
			const centre = new THREE.Vector3();
			ballGeometry.boundingBox.getCenter(centre);
			ballGeometry.translate(-centre.x, -centre.y, -centre.z);
			ballMaterial = child.material;
		}
	});
	buildEggRig(ballGeometry, ballMaterial);
	buildEggWeb();
	measureFrom = performance.now() + 3000;		// start the frame-rate check once everything is loaded
	status('Orange 0 = XTS position 0 mm; positions count up in the arrow direction. Drag to rotate, scroll to zoom, right-drag to pan, or use the buttons. Iso resets the view.');
}

// ------------------------------------------------------------------ zero point label
// A glowing seven-segment '0' bobs above the orange cone (always facing the viewer), and three chevrons on the module
// tops just past position 0 light up one after another in the positive travel direction.
const zeroLabel = { digit: null, baseY: 0, chevrons: [] };
function buildZeroLabel(zero) {
	const on = new THREE.MeshStandardMaterial({ color: 0xF59E0B, emissive: 0xF59E0B, emissiveIntensity: 0.9, roughness: 0.4 });
	const off = new THREE.MeshStandardMaterial({ color: 0xD8DEE6, transparent: true, opacity: 0.35, roughness: 0.6 });
	const W = 30, H = 56, T = 6.5, GAP = 1.6;		// digit width, height, segment thickness, mm
	const digit = new THREE.Group();
	const horizontal = new THREE.BoxGeometry(W - 2 * T - 2 * GAP + T, T, 3);
	const vertical = new THREE.BoxGeometry(T, H / 2 - T / 2 - 2 * GAP, 3);
	const seg = (geometry, x, y, lit) => { const m = new THREE.Mesh(geometry, lit ? on : off); m.position.set(x, y, 0); digit.add(m); };
	seg(horizontal, 0, H / 2 - T / 2, true);							// a
	seg(vertical, W / 2 - T / 2, H / 4, true);							// b
	seg(vertical, W / 2 - T / 2, -H / 4, true);							// c
	seg(horizontal, 0, -H / 2 + T / 2, true);							// d
	seg(vertical, -W / 2 + T / 2, -H / 4, true);						// e
	seg(vertical, -W / 2 + T / 2, H / 4, true);							// f
	seg(horizontal, 0, 0, false);										// g (off: a zero)
	const plate = new THREE.Mesh(new THREE.PlaneGeometry(W + 16, H + 16),
		new THREE.MeshBasicMaterial({ color: 0x1F2933, transparent: true, opacity: 0.78, side: THREE.DoubleSide }));
	plate.position.z = -2.5;
	digit.add(plate);
	const SCALE = 0.5;		// digit size: half of the drawn 30 x 56 mm
	digit.scale.setScalar(SCALE);
	zeroLabel.baseY = CONFIG.trackTopHeight + 40 + 16 + SCALE * H / 2;
	digit.position.set(zero.x, zeroLabel.baseY, zero.z);
	scene.add(digit);
	zeroLabel.digit = digit;
	// chevrons on the module top, a little inside the rail line, pointing along +position
	const shape = new THREE.Shape();
	shape.moveTo(-7, -11); shape.lineTo(3, 0); shape.lineTo(-7, 11); shape.lineTo(-1, 11); shape.lineTo(9, 0); shape.lineTo(-1, -11);
	shape.closePath();
	const chevronGeometry = new THREE.ShapeGeometry(shape);
	chevronGeometry.scale(1.6, 1.6, 1);
	chevronGeometry.rotateX(-Math.PI / 2);		// lie flat, pointing along local +x
	[50, 95, 140].forEach((s) => {
		const pose = poseAt(s);
		const material = new THREE.MeshBasicMaterial({ color: 0xF59E0B, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
		const chevron = new THREE.Mesh(chevronGeometry, material);
		// inward normal of the travel direction (towards the track centre)
		let nx = -Math.sin(pose.heading), nz = Math.cos(pose.heading);
		if (nx * -pose.x + nz * -pose.z < 0) { nx = -nx; nz = -nz; }
		chevron.position.set(pose.x + nx * 42, CONFIG.trackTopHeight + 1.5, pose.z + nz * 42);
		chevron.rotation.y = -pose.heading;
		scene.add(chevron);
		zeroLabel.chevrons.push(material);
	});
}
function updateZeroLabel(now) {
	if (!zeroLabel.digit) return;
	const t = now / 1000;
	zeroLabel.digit.position.y = zeroLabel.baseY + 4 * Math.abs(Math.sin(t * 2.2));		// bounce
	zeroLabel.digit.quaternion.copy(camera.quaternion);									// face the viewer
	const step = Math.floor(t * 3) % (zeroLabel.chevrons.length + 1);					// marching chevrons
	zeroLabel.chevrons.forEach((material, i) => { material.opacity = i < step ? 0.95 : 0.22; });
}

// ------------------------------------------------------------------ egg web (tooling 'eggweb', concept)
// A short stiff mast on every mover. A cord of silicone tubing (fixed length, no spring or spool) runs from the hub in the
// centre of the oval over the mast top pulley, then down, up and down the mast over two more pulleys to an anchor at
// the mast foot: the long run keeps the stretch moderate while the reach to the centre roughly doubles each half lap.
// Movers k and k+2 are always half a lap apart, mirror-symmetric through the centre on this oval: opposite cords have
// the same length and the same pull, so the hub stays centred; only its height changes (solved every frame).
// Cord model: silicone tubing 1.6 x 3.2 mm (1/16" x 1/8"), Shore A 50, axial stiffness EA about 12 N (estimate: measure
// it by hanging a known weight on a known length and set cordEA).
const WEB = {
	mastHeight: 190, mastRadius: 7, hubRadius: 14, load: 0.075 * 9.81,
	cordEA: 12,			// N per unit strain (force at 100 % stretch, linear estimate)
	passes: 3,			// cord runs along the mast: down, up, down
	pulleyLow: 30,		// lower pulleys / anchor above the mast foot, mm
	preStretch: 0.18,	// stretch at the shortest reach
	cordRadius: 1.6,	// drawn radius, mm (3.2 mm tubing)
	cordSpacing: 7,		// mm between the runs along the mast
};
const eggWeb = { parts: [], hub: null, cradle: null, mastTop: 0, extra: 0, restLength: 0, stretch: [0, 0], tension: [0, 0] };
const CORD_RELAXED = new THREE.Color(0xD7EEF8), CORD_STRETCHED = new THREE.Color(0xF59E0B);
function buildEggWeb() {
	const steel = new THREE.MeshStandardMaterial({ color: 0x8C96A1, roughness: 0.35, metalness: 0.75 });
	const dark = new THREE.MeshStandardMaterial({ color: 0x2B3138, roughness: 0.5, metalness: 0.4 });
	eggWeb.mastTop = CONFIG.trackTopHeight + CONFIG.egg.moverTop + WEB.mastHeight;
	eggWeb.extra = WEB.passes * (WEB.mastHeight - WEB.pulleyLow);
	// rest length: the shortest reach on this track (straight middle) with the pre-stretch
	const minReach = Math.min(...path.map(([x, z]) => Math.hypot(x, z))) - WEB.hubRadius;
	eggWeb.restLength = (minReach + eggWeb.extra) / (1 + WEB.preStretch);
	const pulleyGeometry = new THREE.CylinderGeometry(7, 7, 5, 20);
	const cordGeometry = new THREE.CylinderGeometry(WEB.cordRadius, WEB.cordRadius, 1, 8);
	movers.forEach((mover) => {
		const mast = new THREE.Mesh(new THREE.CylinderGeometry(WEB.mastRadius * 0.8, WEB.mastRadius, 1, 20), steel);	// unit height
		mast.castShadow = true;
		const cordMaterial = new THREE.MeshStandardMaterial({ color: CORD_RELAXED.clone(), roughness: 0.35, transparent: true, opacity: 0.92 });
		const line = new THREE.Mesh(cordGeometry, cordMaterial);
		const runs = [0, 1, 2].map(() => new THREE.Mesh(cordGeometry, cordMaterial));
		const pulleys = [0, 1, 2].map(() => new THREE.Mesh(pulleyGeometry, dark));
		const anchor = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 10), dark);
		scene.add(mast, line, anchor, ...runs, ...pulleys);
		eggWeb.parts.push({ mast, line, runs, pulleys, anchor, cordMaterial, mover });
	});
	const hub = new THREE.Mesh(new THREE.SphereGeometry(WEB.hubRadius * 0.55, 24, 16), steel);
	const cradle = new THREE.Mesh(new THREE.TorusGeometry(15, 2.2, 12, 40), steel);
	cradle.rotation.x = Math.PI / 2;
	scene.add(hub, cradle);
	eggWeb.hub = hub;
	eggWeb.cradle = cradle;
}
const webA = new THREE.Vector3(), webB = new THREE.Vector3(), webUp = new THREE.Vector3(0, 1, 0);
function placeRod(mesh, from, to) {
	webA.subVectors(to, from);
	const length = webA.length();
	mesh.position.copy(from).addScaledVector(webA, 0.5);
	mesh.scale.set(1, Math.max(length, 0.001), 1);
	mesh.quaternion.setFromUnitVectors(webUp, webA.normalize());
	return length;
}
function cordTension(lineLength) {
	return Math.max(0, WEB.cordEA * ((lineLength + eggWeb.extra) / eggWeb.restLength - 1));
}
function updateEggWeb() {
	const show = CONFIG.tooling === 'eggweb';
	eggWeb.parts.forEach((p) => {
		[p.mast, p.line, p.anchor, ...p.runs, ...p.pulleys].forEach((m) => { m.visible = show; });
	});
	if (eggWeb.hub) eggWeb.hub.visible = eggWeb.cradle.visible = show;
	if (!show || !eggWeb.hub) return;
	// mast tops (world) and their horizontal reach to the hub
	const tops = eggWeb.parts.map((p) => new THREE.Vector3(p.mover.group.position.x, eggWeb.mastTop, p.mover.group.position.z));
	const reach = tops.map((t) => Math.max(Math.hypot(t.x, t.z) - WEB.hubRadius, 1));
	// hub sag h below the mast tops where the four cords' vertical pull carries the load
	let lo = 0, hi = 400;
	for (let i = 0; i < 40; i++) {
		const h = (lo + hi) / 2;
		const lift = reach.reduce((sum, r) => { const L = Math.hypot(r, h); return sum + cordTension(L) * h / L; }, 0);
		if (lift < WEB.load) lo = h; else hi = h;
	}
	const hubY = eggWeb.mastTop - lo;
	eggWeb.hub.position.set(0, hubY, 0);
	eggWeb.cradle.position.set(0, hubY + 6, 0);
	webB.set(0, hubY, 0);
	const footY = CONFIG.trackTopHeight + CONFIG.egg.moverTop;
	const stretches = [], tensions = [];
	eggWeb.parts.forEach((p, i) => {
		const top = tops[i];
		placeRod(p.mast, new THREE.Vector3(top.x, footY, top.z), top);
		const lineLength = placeRod(p.line, top, webB);
		// runs along the mast, side by side in the travel direction: down, up, down to the anchor
		const heading = -p.mover.group.rotation.y;
		const tx = Math.cos(heading) * WEB.cordSpacing, tz = Math.sin(heading) * WEB.cordSpacing;
		const high = (k) => new THREE.Vector3(top.x + tx * k, eggWeb.mastTop, top.z + tz * k);
		const low = (k) => new THREE.Vector3(top.x + tx * k, footY + WEB.pulleyLow, top.z + tz * k);
		placeRod(p.runs[0], high(0), low(0.5));
		placeRod(p.runs[1], low(0.5), high(1));
		placeRod(p.runs[2], high(1), low(1.5));
		[high(0), low(0.5), high(1)].forEach((at, k) => {
			p.pulleys[k].position.copy(at);
			p.pulleys[k].rotation.set(0, heading, Math.PI / 2);
		});
		p.anchor.position.copy(low(1.5));
		const stretch = (lineLength + eggWeb.extra) / eggWeb.restLength - 1;
		stretches.push(stretch);
		tensions.push(cordTension(lineLength));
		p.cordMaterial.color.copy(CORD_RELAXED).lerp(CORD_STRETCHED, Math.min(Math.max((stretch - WEB.preStretch) / 0.4, 0), 1));
	});
	eggWeb.stretch = [Math.min(...stretches), Math.max(...stretches)];
	eggWeb.tension = [Math.min(...tensions), Math.max(...tensions)];
	// the object sits in the cradle on the hub
	const e = CONFIG.egg;
	const eggScale = (CONFIG.objectSize > 0 ? CONFIG.objectSize : 2 * e.eggRadius) / (2 * e.eggRadius);
	eggRig.egg.position.set(0, hubY + 6 + e.eggHalfHeight * eggScale - 4, 0);
	const ballSize = CONFIG.objectSize > 0 ? CONFIG.objectSize : 70;
	eggRig.ball.position.set(0, hubY + 6 + ballSize / 2 - 6, 0);
}

// ------------------------------------------------------------------ egg rig (tooling 'egg')
const eggRig = { meshes: [], egg: null };
function buildEggRig(ballGeometry, ballMaterialFromModel) {
	const e = CONFIG.egg;
	const eggY = CONFIG.trackTopHeight + e.height;
	const carbon = new THREE.MeshStandardMaterial({ color: 0x23272B, roughness: 0.35, metalness: 0.3 });
	const aluminium = new THREE.MeshStandardMaterial({ color: 0xC9D1DA, roughness: 0.25, metalness: 0.85 });
	const rubber = new THREE.MeshStandardMaterial({ color: 0x1B1B1B, roughness: 0.9 });
	const eggMaterial = new THREE.MeshStandardMaterial({ color: 0xF2E6D2, roughness: 0.55 });
	const egg = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), eggMaterial);
	egg.scale.set(e.eggRadius, e.eggHalfHeight, e.eggRadius);
	egg.position.set(0, eggY, 0);
	egg.castShadow = true;
	scene.add(egg);
	eggRig.egg = egg;
	eggRig.eggMaterial = eggMaterial;
	// objects: tennis ball at the rig centre, and one object between the paddles of each pair
	const ballMaterial = ballMaterialFromModel || new THREE.MeshStandardMaterial({ color: 0xD4E157, roughness: 0.95 });
	const ball = new THREE.Mesh(ballGeometry || new THREE.SphereGeometry(CONFIG.tennisBallRadius, 40, 28), ballMaterial);
	ball.castShadow = true;
	ball.position.set(0, eggY, 0);
	scene.add(ball);
	eggRig.ball = ball;
	eggRig.ballMaterial = ballMaterial;
	eggRig.softBallMaterial = new THREE.MeshStandardMaterial({ color: CONFIG.softBallColor, roughness: 0.85 });
	eggRig.pairObjects = [0, 1, 2].map(() => {		// gap 1-2, gap 3-4, gap 2-3 (train)
		const group = new THREE.Group();
		const pairEgg = new THREE.Mesh(egg.geometry, eggMaterial.clone());
		pairEgg.scale.copy(egg.scale);
		const pairBall = new THREE.Mesh(ball.geometry, ballMaterial);
		pairEgg.castShadow = pairBall.castShadow = true;
		group.add(pairEgg, pairBall);
		group.userData = { egg: pairEgg, ball: pairBall };
		scene.add(group);
		return group;
	});
	movers.forEach((mover) => {
		// mast in the mover group: from the mover top plate up to the pivot, leaning inward
		const mast = new THREE.Mesh(new THREE.CylinderGeometry(e.mastRadius, e.mastRadius, 1, 20), carbon);
		mast.castShadow = true;
		const bearing = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 6, 24), aluminium);
		mover.group.add(mast);
		mover.group.add(bearing);
		// pin in the scene: three nested sections and the tip, aimed at the egg each frame
		const pin = new THREE.Group();
		const sections = e.sectionRadii.map((radius) => {
			const section = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, e.sectionLength, 20), aluminium);
			section.rotation.x = Math.PI / 2;		// cylinder along the pin (local z)
			section.castShadow = true;
			pin.add(section);
			return section;
		});
		const tip = new THREE.Mesh(new THREE.SphereGeometry(e.tipRadius, 20, 14), rubber);
		pin.add(tip);
		scene.add(pin);
		mover.eggParts = { mast, bearing, pin, sections, tip };
		eggRig.meshes.push(mast, bearing, pin);
	});
}

const tmpPivot = new THREE.Vector3();
function updateEggRig(mover, side) {
	const e = CONFIG.egg, parts = mover.eggParts;
	if (!parts) return;
	const show = CONFIG.tooling === 'egg';
	parts.mast.visible = parts.bearing.visible = parts.pin.visible = show;
	mover.holder.children.forEach((child) => {
		if (child.userData.isPaddle) child.visible = CONFIG.tooling === 'paddle';
		if (child.userData.isBallHolder) child.visible = CONFIG.tooling === 'ballholder';
	});
	if (!show) return;
	const eggY = CONFIG.trackTopHeight + e.height;
	// mast from the top plate (rail line) up to the pivot, pivotInside towards the track centre
	const baseY = CONFIG.trackTopHeight + e.moverTop, inward = -side * e.pivotInside;
	const length = Math.hypot(eggY - baseY, e.pivotInside);
	parts.mast.scale.set(1, length, 1);
	parts.mast.position.set(0, (baseY + eggY) / 2, inward / 2);
	parts.mast.rotation.set(Math.atan2(inward, eggY - baseY), 0, 0);
	parts.bearing.position.set(0, eggY, inward);
	// pin: from the pivot (world) towards the egg centre, telescoping to reach the egg equator
	mover.group.updateMatrixWorld();
	tmpPivot.set(0, eggY, inward);
	mover.group.localToWorld(tmpPivot);
	const reach = Math.hypot(tmpPivot.x, tmpPivot.z) - e.eggRadius - e.tipRadius * 0.6;
	parts.pin.position.copy(tmpPivot);
	parts.pin.lookAt(0, eggY, 0);
	const extension = Math.max(0, reach - e.sectionLength);
	parts.sections.forEach((section, i) => {
		const offset = (extension / (parts.sections.length - 1)) * i;		// inner sections slide out evenly
		section.position.set(0, 0, e.sectionLength / 2 + offset);
	});
	parts.tip.position.set(0, 0, reach);
}
loadScene().catch((error) => { status('3D models could not be loaded: ' + error); console.error(error); });

// ------------------------------------------------------------------ ball holder: cups turned by the guide arm
// The guide disc rides the rail 'arm' mm from the mast (behind a leader, ahead of a follower), so the crossbar with
// the cups points at that spot of the rail. Sets the turn of the cup group and keeps the crossbar direction
// (cupAxis: heading angle in the travel sense) and the mast position for the object between the cups.
function turnCups(mover, index, pose) {
	const arm = CONFIG.ballHolderModel.arm, toward = index % 2 === 0 ? -1 : 1;	// leader: disc behind, follower: ahead
	let along = arm, disc = pose;
	for (let i = 0; i < 3; i++) {		// the disc is 'arm' mm away in a straight line, a little more along a curve
		disc = poseAt(mover.drawPosition + toward * along);
		along *= arm / Math.max(Math.hypot(disc.x - pose.x, disc.z - pose.z), 1);
	}
	mover.cupAxis = Math.atan2(toward * (disc.z - pose.z), toward * (disc.x - pose.x));
	let turn = mover.cupAxis - pose.heading;
	turn = Math.atan2(Math.sin(turn), Math.cos(turn));
	mover.cupPivot.rotation.x = -turn;		// about the mast (mover x = up)
	const outward = moverSide * CONFIG.moverOffset.normal + CONFIG.ballHolderObject.radial;
	mover.cupMast = { x: pose.x - Math.sin(pose.heading) * moverSide * outward, z: pose.z + Math.cos(pose.heading) * moverSide * outward };
}

// ------------------------------------------------------------------ objects (egg, dummy egg, tennis ball, soft ball)
function updateObjects() {
	if (!eggRig.egg) return;
	const web = CONFIG.tooling === 'eggweb';
	const rig = CONFIG.tooling === 'egg' || web, object = CONFIG.object;
	const isEgg = object === 'egg' || object === 'dummyegg';
	const isBall = object === 'tennisball' || object === 'softball';
	const ballMaterial = object === 'softball' ? eggRig.softBallMaterial : eggRig.ballMaterial;
	// object size from the PLC (mm along the track): balls scale from the 70 mm model, eggs from 45 mm
	const e = CONFIG.egg, size = CONFIG.objectSize > 0 ? CONFIG.objectSize : (isEgg ? 2 * e.eggRadius : 70);
	const ballScale = size / 70, eggScale = size / (2 * e.eggRadius);
	eggRig.eggMaterial.color.setHex(object === 'dummyegg' ? 0xF7F7F4 : 0xF2E6D2);
	eggRig.egg.visible = rig && isEgg;
	eggRig.ball.visible = rig && isBall;
	eggRig.ball.material = ballMaterial;
	if (!web) {		// egg rig: object at the rig centre (the egg web places it on its hub)
		eggRig.egg.position.set(0, CONFIG.trackTopHeight + e.height, 0);
		eggRig.ball.position.set(0, CONFIG.trackTopHeight + e.height, 0);
	}
	// paddle / ball holder tooling: each pair's own object sits between its leader and follower
	eggRig.pairObjects.forEach((group, pair) => {
		const leader = pair === 2 ? movers[1] : movers[pair * 2], follower = pair === 2 ? movers[2] : movers[pair * 2 + 1];
		const pairObject = CONFIG.pairObject[pair] ?? (pair < 2 ? object : 'none');
		const pairIsEgg = pairObject === 'egg' || pairObject === 'dummyegg';
		const pairIsBall = pairObject === 'tennisball' || pairObject === 'softball';
		const pairSizeSet = CONFIG.pairObjectSize[pair] ?? CONFIG.objectSize;
		const pairSize = pairSizeSet > 0 ? pairSizeSet : (pairIsEgg ? 2 * e.eggRadius : 70);
		group.visible = !rig && (pairIsEgg || pairIsBall);
		if (!group.visible) return;
		// same extrapolated positions as the drawn movers, so the object moves as smoothly as they do
		const length = CONFIG.trackLength;
		const leaderAt = leader.drawPosition ?? leader.position, followerAt = follower.drawPosition ?? follower.position;
		const gap = (((leaderAt - followerAt) % length) + length) % length;
		const pose = poseAt(leaderAt - gap / 2);
		if (CONFIG.tooling === 'ballholder' && leader.cupMast && follower.cupMast) {
			// between the two cups that face each other: each 'contact' mm from its mast along its turned crossbar
			const c = CONFIG.ballHolderModel.contact;
			group.position.set(
				(leader.cupMast.x - c * Math.cos(leader.cupAxis) + follower.cupMast.x + c * Math.cos(follower.cupAxis)) / 2,
				CONFIG.moverOffset.up + CONFIG.ballHolderObject.up,
				(leader.cupMast.z - c * Math.sin(leader.cupAxis) + follower.cupMast.z + c * Math.sin(follower.cupAxis)) / 2);
		} else if (CONFIG.tooling === 'ballholder') {
			// between the cups: cup axis height and radial position from the ball holder model
			const outward = moverSide * CONFIG.moverOffset.normal + CONFIG.ballHolderObject.radial;
			group.position.set(pose.x - Math.sin(pose.heading) * moverSide * outward, CONFIG.moverOffset.up
				+ CONFIG.ballHolderObject.up, pose.z + Math.cos(pose.heading) * moverSide * outward);
		} else {
			group.position.set(pose.x, CONFIG.objectHeight, pose.z);
		}
		const pairEggScale = pairSize / (2 * e.eggRadius);
		group.userData.egg.visible = pairIsEgg;
		group.userData.egg.material.color.setHex(pairObject === 'dummyegg' ? 0xF7F7F4 : 0xF2E6D2);
		group.userData.ball.visible = pairIsBall;
		group.userData.ball.material = pairObject === 'softball' ? eggRig.softBallMaterial : eggRig.ballMaterial;
		group.userData.ball.scale.setScalar(pairSize / 70);
		group.userData.egg.scale.set(e.eggRadius * pairEggScale, e.eggHalfHeight * pairEggScale, e.eggRadius * pairEggScale);
	});
}

const tchmi = (() => { try { return window.parent && window.parent !== window ? window.parent.TcHmi : undefined; } catch (e) { return undefined; } })();
const live = !!(tchmi && tchmi.Symbol);
const badgeText = live ? 'Live' : 'Simulation';
document.getElementById('badge').textContent = badgeText;
document.getElementById('badge').classList.toggle('sim', !live);


// ------------------------------------------------------------------ CPU load bubbles (TwinCAT cores and Windows)
// From the PLC (FB_CoreLoad): one bubble per TwinCAT core with its real-time load, plus one bubble with the Windows
// load (all Windows cores). Green below 60 %, yellow below 85 %, red above. Top left; its header folds the card.
const coreBox = document.getElementById('cores');
// each panel (CPU load top left, render details top right) folds with its own header; the browser remembers it
function foldable(panelId, headId, key) {
	const panel = document.getElementById(panelId);
	try { if (localStorage.getItem(key) === '1') panel.classList.add('folded'); } catch (e) { /* private mode */ }
	document.getElementById(headId).addEventListener('click', () => {
		panel.classList.toggle('folded');
		try { localStorage.setItem(key, panel.classList.contains('folded') ? '1' : '0'); } catch (e) { /* private mode */ }
	});
}
foldable('corePanel', 'coreHead', 'xtsCoresFolded');
foldable('renderPanel', 'badge', 'xtsRenderFolded');
function loadColor(p) { return p < 60 ? '#22A447' : p < 85 ? '#F2B705' : '#D32F2F'; }
function bubble(label, load, title) {
	const p = Math.max(0, Math.min(100, Math.round(load)));
	return `<div class="core" title="${title}: ${p} %"><div class="ring" style="--p:${p};--c:${loadColor(p)}"><span>${p}</span></div>` +
		`<b>${label}</b></div>`;
}
let coreKey = '';
function showCores(isTwinCAT, load, windowsLoad, windowsValid) {
	let html = '';
	(isTwinCAT || []).forEach((rt, i) => { if (rt) html += bubble(`RT ${i}`, load[i], `TwinCAT core ${i}`); });
	if (windowsValid) html += bubble('WIN', windowsLoad, 'Windows CPU load');
	if (html !== coreKey) { coreBox.innerHTML = html; coreKey = html; }
}


// ------------------------------------------------------------------ speed slider and Free Jog dial (3D view overlays)
// Live: the PLC shows the slider while Speed Followers runs (bSpeedSlider) and the dial in Free Jog (bJogDial); they write
// stHmi.lrSpeedRequest (mm/s) and stHmi.lrJogAngle (deg, continuous: past 360 keeps going forward). Writes are
// throttled; while the user drags, PLC values do not move the controls.
const controls3d = {
	speedPanel: document.getElementById('speedPanel'), slider: document.getElementById('speedSlider'),
	jogPanel: document.getElementById('jogPanel'), dial: document.getElementById('jogDial'),
	speedEditing: false, jogEditing: false, jogAngle: 0, jogActual: 0, lastWrite: { speed: 0, jog: 0 }, pending: {}, timers: {},
	speedShown: false, jogShown: false,
};
const simJog = new URLSearchParams(location.search).get('jog') === '1';
function writeHmi(member, value, key) {
	// at most one write per 80 ms; the last value is always sent (trailing write), so the PLC ends on the final position
	controls3d.pending[key] = value;
	clearTimeout(controls3d.timers[key]);
	const now = performance.now();
	if (now - controls3d.lastWrite[key] >= 80) {
		controls3d.lastWrite[key] = now;
		flushHmi(member, key);
	} else {
		controls3d.timers[key] = setTimeout(() => { controls3d.lastWrite[key] = performance.now(); flushHmi(member, key); }, 90);
	}
}
function flushHmi(member, key) {
	if (!(key in controls3d.pending)) return;
	const value = controls3d.pending[key];
	delete controls3d.pending[key];
	if (live) tchmi.Symbol.writeEx(`%s%${CONFIG.symbolRoot}::${member}%/s%`, value, () => {});
}
// speed slider
function showSpeed(value, limit) {
	controls3d.slider.max = Math.max(50, Math.round(limit));
	if (!controls3d.speedEditing) controls3d.slider.value = Math.round(value);
	document.getElementById('speedValue').textContent = Math.round(controls3d.speedEditing ? controls3d.slider.value : value);
	document.getElementById('speedLimit').textContent = `max ${Math.round(limit)}`;
}
controls3d.slider.addEventListener('pointerdown', () => { controls3d.speedEditing = true; });
controls3d.slider.addEventListener('input', () => {
	const v = Number(controls3d.slider.value);
	document.getElementById('speedValue').textContent = v;
	if (!live) CONFIG.simulationRingSpeed = v;
	writeHmi('lrSpeedRequest', v, 'speed');
});
const endSpeedEdit = () => { if (!controls3d.speedEditing) return; controls3d.speedEditing = false; flushHmi('lrSpeedRequest', 'speed'); };
controls3d.slider.addEventListener('change', endSpeedEdit);
window.addEventListener('pointerup', endSpeedEdit);
// jog dial: angle 0 at the top, clockwise = forward
function dialPoint(deg, r) { const a = deg * Math.PI / 180; return [100 + r * Math.sin(a), 100 - r * Math.cos(a)]; }
function drawDial() {
	const target = controls3d.jogAngle, shown = ((target % 360) + 360) % 360;
	const [kx, ky] = dialPoint(target, 86);
	const knob = document.getElementById('jogKnob');
	knob.setAttribute('cx', kx.toFixed(1)); knob.setAttribute('cy', ky.toFixed(1));
	const [ax, ay] = dialPoint(controls3d.jogActual, 70);
	const actual = document.getElementById('jogActual');
	actual.setAttribute('x2', ax.toFixed(1)); actual.setAttribute('y2', ay.toFixed(1));
	document.getElementById('jogAngleText').textContent = `${shown.toFixed(0)}\u00B0`;
	const lap = Math.floor(target / 360);
	document.getElementById('jogLapText').textContent = `lap ${lap >= 0 ? '+' : ''}${lap}  \u00B7  ${(shown / 360 * CONFIG.trackLength).toFixed(0)} mm`;
}
function setJog(angle) {
	controls3d.jogAngle = angle;
	drawDial();
	writeHmi('lrJogAngle', angle, 'jog');
}
let dialLast = null;
function pointerAngle(event) {
	const r = controls3d.dial.getBoundingClientRect();
	return Math.atan2(event.clientX - (r.left + r.width / 2), -(event.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
}
controls3d.dial.addEventListener('pointerdown', (event) => {
	controls3d.jogEditing = true; dialLast = pointerAngle(event);
	try { controls3d.dial.setPointerCapture(event.pointerId); } catch (e) { /* synthetic pointer */ }
});
controls3d.dial.addEventListener('pointermove', (event) => {
	if (dialLast === null) return;
	const a = pointerAngle(event);
	let delta = a - dialLast;
	if (delta > 180) delta -= 360;
	if (delta < -180) delta += 360;
	dialLast = a;
	setJog(controls3d.jogAngle + delta);
});
const endJogEdit = () => { if (dialLast === null) return; dialLast = null; controls3d.jogEditing = false; flushHmi('lrJogAngle', 'jog'); };
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => controls3d.dial.addEventListener(n, endJogEdit));
document.querySelectorAll('#jogPanel [data-step]').forEach((b) => b.addEventListener('click', () => {
	setJog(controls3d.jogAngle + Number(b.dataset.step));
	flushHmi('lrJogAngle', 'jog');
}));
function showControls(hmi) {
	const speedOn = !!hmi.bSpeedSlider, jogOn = !!hmi.bJogDial;
	controls3d.speedPanel.classList.toggle('on', speedOn);
	controls3d.jogPanel.classList.toggle('on', jogOn);
	// a selected object's max speed holds the ring back: yellow panel and a note that says which one and what to do
	const limited = !!hmi.bObjectLimitsSpeed;
	const note = limited ? `${hmi.sSpeedLimitObject || 'The selected object'} limits the speed to ${Math.round(hmi.lrSpeedLimit || 0)} mm/s. `
		+ 'Select None, or raise its max speed on the Configuration page.' : '';
	controls3d.speedPanel.classList.toggle('limited', limited);
	controls3d.jogPanel.classList.toggle('limited', limited);
	document.getElementById('speedWarn').textContent = note;
	document.getElementById('jogWarn').textContent = note;
	// The HMI owns the slider and the dial: the PLC's value is taken only when they appear (start value), never while
	// they are in use, so a PLC read that is older than the last write cannot pull them back (no jump, no reversal).
	if (speedOn) {
		if (!controls3d.speedShown) controls3d.slider.value = Math.round(hmi.lrSpeedRequest || 0);
		showSpeed(Number(controls3d.slider.value), hmi.lrSpeedLimit || 2000);
	}
	if (jogOn) {
		if (!controls3d.jogShown) controls3d.jogAngle = hmi.lrJogAngle || 0;
		controls3d.jogActual = hmi.lrJogAngleActual || 0;
		drawDial();
	}
	controls3d.speedShown = speedOn;
	controls3d.jogShown = jogOn;
}

// ------------------------------------------------------------------ data: PLC through the parent HMI, or simulation
let polling = false, toolingKnown = false;
const link = { ok: 0, failed: 0, skipped: 0, last: 0, rate: 0, windowStart: performance.now(), windowOk: 0 };
async function poll() {
	if (polling) { link.skipped++; return; }		// a slow PLC read must not pile up requests
	polling = true;
	try { await pollOnce(); } finally { polling = false; }
}
async function pollOnce() {
	// one request for the whole HMI interface: all values from the same PLC cycle
	const hmi = await new Promise((resolve) => {
		tchmi.Symbol.readEx2(`%s%${CONFIG.symbolRoot}%/s%`, (data) => resolve(data.error === 0 ? data.value : undefined));
	});
	if (!hmi) { link.failed++; return; }
	const now = performance.now();
	link.ok++; link.windowOk++; link.last = now;
	movers.forEach((mover, i) => {
		if (hmi.aMoverPosition) mover.position = hmi.aMoverPosition[i];
		if (hmi.aMoverVelocity) mover.velocity = hmi.aMoverVelocity[i];
		if (hmi.aMoverEnabled) mover.enabled = hmi.aMoverEnabled[i];
		if (hmi.aMoverError) mover.error = hmi.aMoverError[i];
		if (hmi.aMoverForceFollow) mover.forceFollow = hmi.aMoverForceFollow[i];
		mover.stamp = now;
	});
	if (hmi.sToolingModel) {
		// the iso view depends on the tooling: reset once when the first value from the PLC arrives
		const tooling = hmi.sToolingModel === 'eggrig' ? 'egg' : hmi.sToolingModel === 'eggweb' ? 'eggweb'
			: (hmi.sToolingModel === 'ballholder' ? 'ballholder' : 'paddle');
		const first = !toolingKnown;
		toolingKnown = true;
		if (tooling !== CONFIG.tooling) {
			CONFIG.tooling = tooling;
			if (first) resetView();
		}
	}
	if (hmi.sObjectModel) CONFIG.object = hmi.sObjectModel;
	if (typeof hmi.lrObjectSize === 'number') CONFIG.objectSize = hmi.lrObjectSize;
	if (hmi.sObjectModel) CONFIG.pairObject = [hmi.sObjectModel, hmi.sObjectModel34 ?? hmi.sObjectModel, hmi.sObjectModel23 ?? 'none'];
	if (typeof hmi.lrObjectSize === 'number') {
		CONFIG.pairObjectSize = [hmi.lrObjectSize, typeof hmi.lrObjectSize34 === 'number' ? hmi.lrObjectSize34 : hmi.lrObjectSize,
			typeof hmi.lrObjectSize23 === 'number' ? hmi.lrObjectSize23 : 0];
	}
	showControls(hmi);
	if (hmi.aCoreIsTwinCAT) showCores(hmi.aCoreIsTwinCAT, hmi.aCoreLoad || [], hmi.nWindowsLoad, hmi.bWindowsLoadValid);
}
if (live) {
	poll();
	setInterval(poll, CONFIG.pollMs);
}

let simulationTime = 0;
const simRing = { position: 0 };
function simulate(dt) {
	simulationTime += dt;
	if (Math.floor(simulationTime * 2) !== Math.floor((simulationTime - dt) * 2)) {		// simulated CPU load, twice a second
		const wave = (base, amp, phase) => base + amp * Math.sin(simulationTime * 0.7 + phase);
		showCores([false, false, true, true], [0, 0, wave(28, 6, 1), wave(46, 9, 2)], wave(22, 8, 0), true);
	}
	const lap = (t, speed, phase) => (phase + speed * t + 120 * Math.sin(t * 0.9 + phase)) % CONFIG.trackLength;
	const leaderA = lap(simulationTime, 140, 0), leaderB = lap(simulationTime, 140, 750);
	// ball holder: clamp spacing as in the PLC (PRG_XtsDemo.ClampSpacing): cup rims touching (82.9 mm) + ball size, less
	// what the ball sinks into the two cups (rim opening 32 mm, 4.6 mm deep) and 8 % of its size as a light squeeze
	const ball = CONFIG.objectSize || 70;
	const seat = Math.min(4.6, ball / 2 - Math.sqrt(Math.max(0, ball * ball / 4 - 16 * 16)));
	const pairGap = CONFIG.tooling === 'ballholder' ? 82.9 + ball - 2 * seat - 0.08 * ball : 240;
	let values = [leaderA, leaderA - pairGap, leaderB, leaderB - pairGap];
	const ring = CONFIG.tooling === 'egg' || CONFIG.tooling === 'eggweb';
	if (ring) {
		// egg rig / egg web: the ring, four movers 375 mm apart; speed from the slider, or Free Jog to the dial (?jog=1)
		if (simJog) {
			const target = controls3d.jogAngle / 360 * CONFIG.trackLength;
			const step = Math.min(Math.abs(target - simRing.position), 600 * dt);
			simRing.position += Math.sign(target - simRing.position) * step;
			controls3d.jogActual = simRing.position / CONFIG.trackLength * 360;
			controls3d.jogPanel.classList.add('on');
			drawDial();
		} else {
			simRing.position += CONFIG.simulationRingSpeed * dt;
			controls3d.speedPanel.classList.add('on');
			showSpeed(CONFIG.simulationRingSpeed, 2000);
		}
		const p = simRing.position;
		values = [p, p - 375, p - 750, p - 1125];
	}
	movers.forEach((mover, i) => {
		mover.position = values[i]; mover.velocity = 0; mover.enabled = true; mover.error = false;
		// force follow (pairs only): the simulated ring of the egg tooling never uses it
		mover.forceFollow = !ring && i % 2 === 1 && Math.floor(simulationTime / 6) % 2 === 1;
		mover.stamp = performance.now();
	});
}

// ------------------------------------------------------------------ render loop
function resize() {
	const width = host.clientWidth || window.innerWidth, height = host.clientHeight || window.innerHeight;
	renderer.setSize(width, height, false);
	renderer.domElement.style.width = width + 'px';
	renderer.domElement.style.height = height + 'px';
	camera.aspect = width / height;
	camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
// ------------------------------------------------------------------ adaptive quality
// Weak panel GPUs (e.g. the C6017) draw few frames per second; at 2 m/s the movers then jump far between frames and
// seem to run backwards (wagon-wheel effect). The page measures its frame rate and steps the quality down until it
// is smooth: 2 = shadows + full resolution, 1 = no shadows, 0 = no shadows + reduced resolution.
// ?quality=0|1|2 in the page address fixes a level.
const forcedQuality = new URLSearchParams(location.search).get('quality');
let quality = forcedQuality !== null ? Number(forcedQuality) : 2;
function applyQuality() {
	const shadows = quality >= 2;
	if (renderer.shadowMap.enabled !== shadows) {
		renderer.shadowMap.enabled = shadows;
		sun.castShadow = shadows;
		scene.traverse((child) => {
			if (child.isMesh) {
				const materials = Array.isArray(child.material) ? child.material : [child.material];
				materials.forEach((material) => { material.needsUpdate = true; });
			}
		});
	}
	const dpr = Math.min(window.devicePixelRatio, 2);
	renderer.setPixelRatio(quality === 0 ? Math.min(dpr, 1) * 0.75 : dpr);
	resize();
}
// Measured only once the models are loaded (plus a short settle time), so loading does not count as a slow
// panel. Steps down below 40 fps, steps back up after two windows above 55 fps.
let fpsFrames = 0, fpsStart = performance.now(), fps = 0, fastWindows = 0, measureFrom = Infinity;
function measure(now) {
	if (now < measureFrom) { fpsFrames = 0; fpsStart = now; return; }
	fpsFrames++;
	if (now - fpsStart >= 2000) {
		fps = Math.round((fpsFrames * 1000) / (now - fpsStart));
		fpsFrames = 0;
		fpsStart = now;
		document.getElementById('badge').textContent = `${badgeText} · ${fps} fps`;
		if (forcedQuality !== null) return;
		if (fps < 40 && quality > 0) {
			quality--; fastWindows = 0; applyQuality();
		} else if (fps > 55 && quality < 2) {
			fastWindows++;
			if (fastWindows >= 2) { quality++; fastWindows = 0; applyQuality(); }
		} else {
			fastWindows = 0;
		}
	}
}
applyQuality();

// ------------------------------------------------------------------ render details (top right card)
const frameStats = { sum: 0, count: 0, worst: 0 };
let gpuName = '';
try {
	const gl = renderer.getContext();
	const ext = gl.getExtension('WEBGL_debug_renderer_info');
	gpuName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
	gpuName = String(gpuName).replace(/^ANGLE \((.*)\)$/, '$1').replace(/ Direct3D.*$/, '').replace(/, or similar/, '');
} catch (e) { gpuName = 'unknown'; }
const QUALITY_TEXT = ['Low: no shadows, 75 % pixels', 'Medium: no shadows', 'High: shadows, full resolution'];
function statRow(label, value, cls) { return `<span>${label}</span><b${cls ? ` class="${cls}"` : ''}>${value}</b>`; }
function updateStats() {
	const now = performance.now();
	const avg = frameStats.count ? frameStats.sum / frameStats.count : 0;
	const worst = frameStats.worst;
	frameStats.sum = 0; frameStats.count = 0; frameStats.worst = 0;
	if ((now - link.windowStart) >= 1000) {
		link.rate = link.windowOk * 1000 / (now - link.windowStart);
		link.windowStart = now; link.windowOk = 0;
	}
	const size = renderer.getDrawingBufferSize(new THREE.Vector2());
	const info = renderer.info;
	const age = link.last ? Math.round(now - link.last) : null;
	let html = '<div class="sec">Render</div>';
	html += statRow('Frame rate', `${fps || '-'} fps`, fps && fps < 25 ? 'bad' : fps && fps < 40 ? 'warn' : '');
	html += statRow('Frame time avg / worst', `${avg.toFixed(1)} / ${worst.toFixed(1)} ms`, worst > 100 ? 'bad' : worst > 40 ? 'warn' : '');
	html += statRow('Quality', `${QUALITY_TEXT[quality]}${forcedQuality !== null ? ' (fixed)' : ''}`);
	html += statRow('Resolution', `${size.x} x ${size.y} px @ ${renderer.getPixelRatio().toFixed(2)}`);
	html += '<div class="sec">PLC data</div>';
	if (live) {
		html += statRow('Data age', age === null ? '-' : `${age} ms`, age === null || age > 1000 ? 'bad' : age > 300 ? 'warn' : '');
		html += statRow('Reads per second', link.rate.toFixed(1));
		html += statRow('Failed / skipped reads', `${link.failed} / ${link.skipped}`, link.failed ? 'warn' : '');
	} else {
		html += statRow('Source', 'Simulation (no HMI)');
	}
	if (CONFIG.tooling === 'eggweb') {
		html += '<div class="sec">Egg web cords</div>';
		html += statRow('Stretch now', `${(100 * eggWeb.stretch[0]).toFixed(0)} .. ${(100 * eggWeb.stretch[1]).toFixed(0)} %`);
		html += statRow('Pull now', `${eggWeb.tension[0].toFixed(1)} .. ${eggWeb.tension[1].toFixed(1)} N`);
	}
	html += '<div class="sec">GPU and scene</div>';
	html += statRow('GPU', gpuName.length > 34 ? gpuName.slice(0, 33) + '...' : gpuName);
	html += statRow('Draw calls / frame', info.render.calls);
	html += statRow('Triangles / frame', info.render.triangles.toLocaleString('en-US'));
	html += statRow('Geometries / textures', `${info.memory.geometries} / ${info.memory.textures}`);
	document.getElementById('stats').innerHTML = html;
}
setInterval(updateStats, 500);

function frame(now) {
	measure(now);
	const frameMs = now - last;
	if (frameMs > 0 && frameMs < 5000) {
		frameStats.sum += frameMs; frameStats.count++;
		frameStats.worst = Math.max(frameStats.worst, frameMs);
	}
	const dt = Math.min((now - last) / 1000, 0.1);
	last = now;
	if (!live) simulate(dt);
	navStep(dt);
	if (path) {
		movers.forEach((mover, index) => {
			const age = Math.min((now - mover.stamp) / 1000, 0.5);
			mover.drawPosition = mover.position + mover.velocity * age;	// extrapolated between polls
			const pose = poseAt(mover.drawPosition);
			mover.group.position.set(pose.x, 0, pose.z);
			mover.group.rotation.y = -pose.heading;
			const color = mover.error ? CONFIG.errorColor : (mover.enabled ? CONFIG.pairColors[index] : CONFIG.offColor);
			if (mover.paddleMaterial) mover.paddleMaterial.color.setHex(color);
			paintLabel(mover.tag, color);
			mover.forceRing.visible = mover.forceFollow;
			if (mover.cupPivot && CONFIG.tooling === 'ballholder') turnCups(mover, index, pose);
			updateEggRig(mover, moverSide);
		});
		updateEggWeb();
		updateObjects();
	}
	updateZeroLabel(now);
	controls.update();
	renderer.render(scene, camera);
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
