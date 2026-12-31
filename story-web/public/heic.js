// Opens iPhone photos (HEIC) in browsers that cannot do it themselves, such as Chrome.
// The reader is large, so it is loaded only when needed.
let reader = null;

function loadReader() {
  reader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/libheif-bundle.js";
    script.onload = () => resolve(self.libheif());
    script.onerror = () => {
      reader = null; // Lets the next try load it again.
      reject(new Error("HEIC reader did not load"));
    };
    document.head.append(script);
  });
  return reader;
}

export async function isHeic(file) {
  const head = new TextDecoder("latin1").decode(await file.slice(4, 12).arrayBuffer());
  return /^ftyp(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(head);
}

export async function decodeHeic(file) {
  const { HeifDecoder } = await loadReader();
  const [image] = new HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
  if (!image) throw new Error("No image in HEIC file");
  try {
    const pixels = new ImageData(image.get_width(), image.get_height());
    await new Promise((resolve, reject) => {
      image.display(pixels, (done) => (done ? resolve() : reject(new Error("HEIC decoding failed"))));
    });
    return await createImageBitmap(pixels);
  } finally {
    image.free();
  }
}
