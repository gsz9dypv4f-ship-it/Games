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
}
