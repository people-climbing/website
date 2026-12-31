// 3D models representing the /videos menu items.
// Each model loads `/models/<name>/scene.gltf` by default, or `path` for `.glb` assets.
const models = [
  {
    name: "katamari",
    relativeScale: 25,
    relativeOffsetY: 100,
    hoverSway: false,
    text: "from the top",
    hash: "A9DAZ4NxY_k",
  },
  {
    name: "strongbad",
    relativeScale: 150,
    relativeOffsetY: 0,
    hoverSway: false,
    text: "quality over opinion",
    hash: "jEUZn7ehFkQ",
  },
  {
    name: "isaac",
    relativeScale: 35,
    relativeOffsetY: 0,
    hoverSway: false,
    text: "dance with me",
    hash: "-MwPIRp8tK0",
  },
  {
    name: "daxter",
    relativeScale: 4,
    relativeOffsetY: 25,
    hoverSway: false,
    hoverLoop: false,
    text: "transparent girl",
    hash: "xbrkV1KaQwc",
  },
  {
    name: "rubikscube",
    relativeScale: 700,
    relativeOffsetY: 50,
    text: "birthday",
    hash: "1H5T4XF3Wis",
  },
  {
    name: "coke",
    relativeScale: 50,
    relativeOffsetY: 0,
    text: "cant kill a cowboy",
    hash: "TRdKqOKR3WE",
  },
  {
    name: "inmato",
    path: "/models/inmato/inmato.glb",
    relativeScale: 89,
    relativeOffsetY: 0,
    text: "mic check",
    hash: "ozjNi3y2E8A",
  },
  // {
  //   name: "fujifilm",
  //   relativeScale: 200,
  //   relativeOffsetY: 50,
  //   relativeRotationY: Math.PI / 2,
  //   text: "mic check",
  //   hash: "ozjNi3y2E8A",
  // },
  {
    name: "monomo",
    path: "/models/monomo/monomo.glb",
    relativeScale: 92,
    relativeOffsetY: 0,
    hoverSway: false,
    text: "seven goblins",
    hash: "3soCEJipSlM",
  },
];

export default models;
