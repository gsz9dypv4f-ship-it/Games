"""Per-model settings for the Blender art pipeline (tools/blender/process_unit.py).

Coordinates are in the normalised model space the game uses: height 1, feet at 0,
facing +Z in glTF (= -Y in Blender), x = the character's left. Joints are
[x, height]; the depth of each joint is measured from the mesh around it.
"""

MODELS = {
    'street-brawler': {
        'kind': 'streetBrawler',
        'rig': 'humanoid',
        # triangle budgets [high, low]: the same limits as scripts/build-models.mjs
        'budget': [10000, 4000],
        'joints': {
            'hip': [0.11, 0.42],
            'knee': [0.12, 0.22],
            'ankle': [0.12, 0.06],
            'toe': [0.12, 0.0],
            'pelvis': 0.44,
            'spine': 0.55,
            'chest': 0.66,
            'neck': 0.80,
            'headTop': 1.0,
            'shoulder': [0.22, 0.74],
            'elbow': [0.28, 0.56],
            'wrist': [0.31, 0.43],
            'hand': [0.32, 0.36],
        },
        # walk: how far each foot travels per step (share of the model's height), keyed in the walk clip
        'stride': 0.2,
        # clip set and character
        'style': 'brawler',
        # card picture: the wind-up (fist cocked back, face clear)
        'heroPose': ['attack', 6],
        'cardYaw': -30,
    },
    'scrap-bot': {
        'kind': 'scrapBot', 'rig': 'humanoid', 'budget': [10000, 4000], 'style': 'brawler', 'stride': 0.16,
        'joints': {'hip': [0.12, 0.24], 'knee': [0.125, 0.13], 'ankle': [0.125, 0.05], 'toe': [0.125, 0.0],
                   'pelvis': 0.27, 'spine': 0.34, 'chest': 0.43, 'neck': 0.56, 'headTop': 1.0,
                   'shoulder': [0.25, 0.53], 'elbow': [0.30, 0.39], 'wrist': [0.33, 0.30], 'hand': [0.35, 0.22]},
        'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'hacker': {
        'kind': 'hacker', 'rig': 'humanoid', 'budget': [10000, 4000], 'style': 'caster', 'stride': 0.2,
        'joints': {'hip': [0.125, 0.33], 'knee': [0.125, 0.18], 'ankle': [0.125, 0.05], 'toe': [0.125, 0.0],
                   'pelvis': 0.35, 'spine': 0.44, 'chest': 0.53, 'neck': 0.64, 'headTop': 1.0,
                   'shoulder': [0.24, 0.55], 'elbow': [0.27, 0.47], 'wrist': [0.29, 0.40], 'hand': [0.30, 0.36]},
        'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'mech-titan': {
        'kind': 'mechTitan', 'rig': 'humanoid', 'budget': [16000, 6000], 'style': 'brawler', 'stride': 0.18,
        'joints': {'hip': [0.165, 0.39], 'knee': [0.17, 0.22], 'ankle': [0.17, 0.08], 'toe': [0.17, 0.0],
                   'pelvis': 0.40, 'spine': 0.50, 'chest': 0.60, 'neck': 0.76, 'headTop': 1.0,
                   'shoulder': [0.30, 0.72], 'elbow': [0.36, 0.54], 'wrist': [0.39, 0.40], 'hand': [0.40, 0.32]},
        'cardFill': 1.14, 'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'void-colossus': {
        'kind': 'voidColossus', 'rig': 'humanoid', 'budget': [16000, 6000], 'style': 'brawler', 'stride': 0.18,
        'joints': {'hip': [0.13, 0.42], 'knee': [0.14, 0.22], 'ankle': [0.14, 0.06], 'toe': [0.14, 0.0],
                   'pelvis': 0.44, 'spine': 0.54, 'chest': 0.64, 'neck': 0.76, 'headTop': 1.0,
                   'shoulder': [0.38, 0.80], 'elbow': [0.44, 0.61], 'wrist': [0.45, 0.43], 'hand': [0.46, 0.34]},
        'cardExposure': 0.55, 'cardWidth': 1.12, 'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'goo-monster': {
        'kind': 'gooMonster', 'rig': 'custom', 'budget': [8000, 3200], 'style': 'blob', 'stride': 0.3,
        'bones': [['body', None, [0, 0.0], [0, 0.45]], ['upper', 'body', [0, 0.45], [0, 0.82]], ['top', 'upper', [0, 0.82], [0, 1.0]]],
        'pivots': ['body', 'upper', 'top'],
        'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'alien-swarm': {
        'kind': 'alienSwarm', 'rig': 'custom', 'budget': [3000, 1200], 'style': 'crawler', 'stride': 0.25,
        'bones': [['body', None, [0, 0, 0.2], [0, 0, 0.75]],
                  ['leg1.L', 'body', [0.149, -0.171, 0.3], [0.297, -0.342, 0.3]],
                  ['foot1.L', 'leg1.L', [0.297, -0.342, 0.3], [0.337, -0.388, 0.0]],
                  ['leg1.R', 'body', [-0.149, -0.171, 0.3], [-0.297, -0.342, 0.3]],
                  ['foot1.R', 'leg1.R', [-0.297, -0.342, 0.3], [-0.337, -0.388, 0.0]],
                  ['leg2.L', 'body', [0.225, -0.032, 0.3], [0.45, -0.063, 0.3]],
                  ['foot2.L', 'leg2.L', [0.45, -0.063, 0.3], [0.51, -0.071, 0.0]],
                  ['leg2.R', 'body', [-0.225, -0.032, 0.3], [-0.45, -0.063, 0.3]],
                  ['foot2.R', 'leg2.R', [-0.45, -0.063, 0.3], [-0.51, -0.071, 0.0]],
                  ['leg3.L', 'body', [0.09, 0.18, 0.3], [0.18, 0.36, 0.3]],
                  ['foot3.L', 'leg3.L', [0.18, 0.36, 0.3], [0.204, 0.408, 0.0]],
                  ['leg3.R', 'body', [-0.09, 0.18, 0.3], [-0.18, 0.36, 0.3]],
                  ['foot3.R', 'leg3.R', [-0.18, 0.36, 0.3], [-0.204, 0.408, 0.0]]],
        'pivots': ['body'],
        'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'laser-drone': {
        'kind': 'laserDrone', 'rig': 'custom', 'budget': [8000, 3200], 'style': 'hover', 'stride': 0.3,
        'bones': [['body', None, [0, 0, 0.2], [0, 0, 0.8]],
                  ['rotor0', 'body', [0.55, 0, 0.92], [0.55, 0, 1.0]], ['rotor1', 'body', [-0.55, 0, 0.92], [-0.55, 0, 1.0]],
                  ['rotor2', 'body', [0.55, 0, 0.3], [0.55, 0, 0.38]], ['rotor3', 'body', [-0.55, 0, 0.3], [-0.55, 0, 0.38]]],
        'pivots': ['rotor0', 'rotor1', 'rotor2', 'rotor3'],
        'heroPose': ['attack', 6], 'cardYaw': -30,
    },
    'raptor-rider': {
        'kind': 'raptorRider', 'rig': 'custom', 'budget': [12000, 5000], 'style': 'runner', 'stride': 0.3,
        'bones': [['hips', None, [0, 0.08, 0.44], [0, -0.2, 0.5]], ['spine', 'hips', [0, -0.2, 0.5], [0, -0.32, 0.56]],
                  ['neck', 'spine', [0, -0.32, 0.56], [0, -0.42, 0.62]], ['head', 'neck', [0, -0.42, 0.62], [0, -0.72, 0.6]],
                  ['tail1', 'hips', [0, 0.12, 0.46], [0, 0.42, 0.55]], ['tail2', 'tail1', [0, 0.42, 0.55], [0, 0.76, 0.63]],
                  ['thigh.L', 'hips', [0.18, 0.02, 0.42], [0.2, -0.12, 0.26]], ['shin.L', 'thigh.L', [0.2, -0.12, 0.26], [0.2, 0.05, 0.1]],
                  ['foot.L', 'shin.L', [0.2, 0.05, 0.1], [0.2, -0.12, 0.0]],
                  ['thigh.R', 'hips', [-0.18, 0.02, 0.42], [-0.2, -0.12, 0.26]], ['shin.R', 'thigh.R', [-0.2, -0.12, 0.26], [-0.2, 0.05, 0.1]],
                  ['foot.R', 'shin.R', [-0.2, 0.05, 0.1], [-0.2, -0.12, 0.0]],
                  ['rider', 'hips', [0, -0.05, 0.55], [0, -0.08, 0.8]], ['riderHead', 'rider', [0, -0.08, 0.8], [0, -0.1, 0.98]]],
        'pivots': {'head': 'head', 'legL': 'thigh.L', 'legR': 'thigh.R', 'tail': 'tail1'},
        'cardFill': 1.32, 'heroPose': ['attack', 6], 'cardYaw': -40,
    },
    'raven-queen': {
        'kind': 'ravenQueen', 'rig': 'custom', 'budget': [12000, 5000], 'style': 'queen', 'stride': 0.3,
        'bones': [['hips', None, [0, 0.3], [0, 0.55]], ['spine', 'hips', [0, 0.55], [0, 0.66]], ['chest', 'spine', [0, 0.66], [0, 0.78]],
                  ['neck', 'chest', [0, 0.78], [0, 0.84]], ['head', 'neck', [0, 0.84], [0, 1.0]],
                  ['upper_arm.R', 'chest', [-0.12, 0.72], [-0.18, 0.6]], ['forearm.R', 'upper_arm.R', [-0.18, 0.6], [-0.2, 0.68]],
                  ['staff', 'forearm.R', [-0.2, 0.68], [-0.2, 0.05]], ['staffTop', 'forearm.R', [-0.2, 0.68], [-0.2, 1.0]],
                  ['upper_arm.L', 'chest', [0.12, 0.72], [0.15, 0.6]], ['forearm.L', 'upper_arm.L', [0.15, 0.6], [0.15, 0.52]],
                  ['wing1.L', 'chest', [0.08, 0.05, 0.74], [0.33, 0.05, 0.68]], ['wing2.L', 'wing1.L', [0.33, 0.05, 0.68], [0.58, 0.05, 0.5]],
                  ['wing1.R', 'chest', [-0.08, 0.05, 0.74], [-0.33, 0.05, 0.68]], ['wing2.R', 'wing1.R', [-0.33, 0.05, 0.68], [-0.58, 0.05, 0.5]]],
        'pivots': {'head': 'neck', 'legL': 'hips', 'legR': 'hips', 'armL': 'upper_arm.L', 'armR': 'upper_arm.R'},
        # the staff is a thin pole and the wings sit behind the cape: keep them from grabbing robe vertices
        'boneRadius': {'upper_arm.R': 0.08, 'upper_arm.L': 0.08, 'forearm.L': 0.08, 'staff': 0.035, 'staffTop': 0.06, 'forearm.R': 0.09, 'wing1.L': 0.12, 'wing1.R': 0.12, 'wing2.L': 0.16, 'wing2.R': 0.16},
        'cardWidth': 1.04, 'heroPose': ['attack', 6], 'cardYaw': -25,
    },
    'reactor-rex': {
        # GOD card. Our own original kaiju, built procedurally (tools/blender/make_reactor_rex.py writes the
        # source): authored facing -Y with its origin between the feet, so no turn and no re-centring (the
        # long tail would pull the footprint centre behind the feet)
        'kind': 'reactorRex', 'yaw': 90, 'center': False, 'minIsland': 0,
        'rig': 'custom', 'budget': [16000, 6000], 'style': 'kaiju',
        # walk: foot travel per step (the kaiju clips plant the feet with IK, so this is exact)
        'stride': 0.16, 'strideFixed': True,
        # the stomp lands at frame 24 of the attack clips (30 fps)
        'impact': 24 / 30,
        # spine, neck, head + jaw, arms, legs and a five-bone tail (head towards -Y)
        'bones': [['hips', None, [0, 0.07, 0.43], [0, 0.0, 0.53]], ['spine', 'hips', [0, 0.0, 0.53], [0, -0.06, 0.63]],
                  ['chest', 'spine', [0, -0.06, 0.63], [0, -0.08, 0.74]], ['neck', 'chest', [0, -0.08, 0.74], [0, -0.2, 0.775]],
                  ['head', 'neck', [0, -0.2, 0.775], [0, -0.5, 0.8]], ['jaw', 'head', [0, -0.215, 0.742], [0, -0.5, 0.71]],
                  ['upper_arm.L', 'chest', [0.2, -0.09, 0.71], [0.255, -0.12, 0.58]], ['forearm.L', 'upper_arm.L', [0.255, -0.12, 0.58], [0.262, -0.31, 0.55]],
                  ['hand.L', 'forearm.L', [0.262, -0.31, 0.55], [0.265, -0.44, 0.48]],
                  ['upper_arm.R', 'chest', [-0.2, -0.09, 0.71], [-0.255, -0.12, 0.58]], ['forearm.R', 'upper_arm.R', [-0.255, -0.12, 0.58], [-0.262, -0.31, 0.55]],
                  ['hand.R', 'forearm.R', [-0.262, -0.31, 0.55], [-0.265, -0.44, 0.48]],
                  ['thigh.L', 'hips', [0.14, 0.02, 0.42], [0.158, -0.055, 0.235]], ['shin.L', 'thigh.L', [0.158, -0.055, 0.235], [0.168, 0.01, 0.075]],
                  ['foot.L', 'shin.L', [0.168, 0.01, 0.075], [0.168, -0.17, 0.02]],
                  ['thigh.R', 'hips', [-0.14, 0.02, 0.42], [-0.158, -0.055, 0.235]], ['shin.R', 'thigh.R', [-0.158, -0.055, 0.235], [-0.168, 0.01, 0.075]],
                  ['foot.R', 'shin.R', [-0.168, 0.01, 0.075], [-0.168, -0.17, 0.02]],
                  ['tail1', 'hips', [0, 0.1, 0.44], [0, 0.3, 0.355]], ['tail2', 'tail1', [0, 0.3, 0.355], [0, 0.5, 0.26]],
                  ['tail3', 'tail2', [0, 0.5, 0.26], [0, 0.7, 0.16]], ['tail4', 'tail3', [0, 0.7, 0.16], [0, 0.88, 0.09]],
                  ['tail5', 'tail4', [0, 0.88, 0.09], [0, 1.09, 0.04]]],
        'pivots': {'head': 'neck', 'legL': 'thigh.L', 'legR': 'thigh.R', 'armL': 'upper_arm.L', 'armR': 'upper_arm.R', 'tail': 'tail1'},
        # rigid parts by material: the upper teeth and eyes ride on the skull, the lower teeth on the jaw
        'materialBones': {'horn_head': 'head', 'horn_jaw': 'jaw', 'eyes': 'head'},
        'boneRadius': {'jaw': 0.09},
        # bone heat on the closed body only; the plates and claws take the weights of the skin under them
        'heatMaterials': ['skin'],
        # the low LOD keeps every plate triangle (the glowing edges are the silhouette)
        'lodKeep': ['plates', 'eyes', 'horn'],
        # card picture: mid-roar, plates blazing, cold blue rim light
        'heroPose': ['attack', 18], 'cardYaw': -48, 'cardFill': 1.5, 'cardMaxY': 0.75, 'cardWidth': 1.0, 'cardExposure': -1.3, 'cardKey': 0.6, 'cardRimPower': 1.6,
        'cardGlow': {'strength': 24.0}, 'cardRim': (0.55, 0.8, 1.0),
        'previewCam': [(1.7, -2.3, 1.1), (0, 0.15, 0.4)],
    },
    'storm-wyrm': {
        # the scan's head points along -X: turn it to face forward
        'kind': 'stormWyrm', 'yaw': 90, 'rig': 'custom', 'budget': [16000, 6000], 'style': 'dragon', 'stride': 0.4,
        # head towards -Y; placed from the side/top views (length 1.56 for height 1)
        'bones': [['hips', None, [0, 0.15, 0.42], [0, -0.15, 0.45]], ['chest', 'hips', [0, -0.15, 0.45], [0, -0.35, 0.5]],
                  ['neck', 'chest', [0, -0.35, 0.5], [0, -0.48, 0.62]], ['head', 'neck', [0, -0.48, 0.62], [0, -0.78, 0.58]],
                  ['tail1', 'hips', [0, 0.15, 0.42], [0, 0.4, 0.3]], ['tail2', 'tail1', [0, 0.4, 0.3], [0, 0.6, 0.15]],
                  ['tail3', 'tail2', [0, 0.6, 0.15], [0, 0.74, 0.45]],
                  ['upper_arm.L', 'chest', [0.22, -0.32, 0.38], [0.24, -0.28, 0.18]], ['forearm.L', 'upper_arm.L', [0.24, -0.28, 0.18], [0.24, -0.4, 0.02]],
                  ['upper_arm.R', 'chest', [-0.22, -0.32, 0.38], [-0.24, -0.28, 0.18]], ['forearm.R', 'upper_arm.R', [-0.24, -0.28, 0.18], [-0.24, -0.4, 0.02]],
                  ['thigh.L', 'hips', [0.2, 0.12, 0.35], [0.22, 0.22, 0.18]], ['shin.L', 'thigh.L', [0.22, 0.22, 0.18], [0.22, 0.1, 0.02]],
                  ['thigh.R', 'hips', [-0.2, 0.12, 0.35], [-0.22, 0.22, 0.18]], ['shin.R', 'thigh.R', [-0.22, 0.22, 0.18], [-0.22, 0.1, 0.02]],
                  ['wing1.L', 'chest', [0.12, -0.15, 0.68], [0.45, -0.1, 0.88]], ['wing2.L', 'wing1.L', [0.45, -0.1, 0.88], [0.8, -0.05, 0.85]],
                  ['wing1.R', 'chest', [-0.12, -0.15, 0.68], [-0.45, -0.1, 0.88]], ['wing2.R', 'wing1.R', [-0.45, -0.1, 0.88], [-0.8, -0.05, 0.85]]],
        'pivots': {'head': 'head', 'legL': 'thigh.L', 'legR': 'thigh.R', 'tail': 'tail1'},
        'boneRadius': {'wing1.L': 0.2, 'wing1.R': 0.2, 'wing2.L': 0.25, 'wing2.R': 0.25},
        'heroPose': ['deploy', 0], 'cardYaw': -30, 'cardFill': 1.15,
    },
}
