/**
 * Generates the game's artwork with the OpenAI Images API.
 *
 *   node --env-file=../who-is-who/.env scripts/generate-art.mjs flagship explosion
 *   node --env-file=../who-is-who/.env scripts/generate-art.mjs --all
 *   node --env-file=../who-is-who/.env scripts/generate-art.mjs frigate --force --reference art/raw/flagship.png
 *
 * Options: --force (regenerate existing), --reference <image> (match another asset's
 * style via the edits endpoint), --quality low|medium|high, --model <id>, --print.
 *
 * Costs money on your OpenAI account. The key is read from OPENAI_API_KEY and is never
 * printed. Originals go to art/raw/; run scripts/optimize-art.mjs to produce the files
 * the game ships in public/art/.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const outDir = join(root, 'art/raw');

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => (flag(name) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const valueFlags = ['quality', 'model', 'reference'];
const names = args.filter((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]?.slice(2)));

const model = option('model', process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2.6-sunburst');
const reference = option('reference', null);

const STYLE =
  'Stylized semi-realistic 3D render, like a polished modern mobile strategy game: clean ' +
  'readable shapes, rich detail, vivid colors, soft even studio lighting.';

/** Ships are seen from directly above so they can lie on the grid in either direction. */
const ship = (subject) =>
  `Game asset: ${subject}, seen from directly above in a perfectly top-down orthographic ` +
  `view (bird's-eye, no perspective, no horizon). The ship lies exactly horizontal with its ` +
  `bow pointing to the right and stretches across the full width of the image, touching ` +
  `neither edge by more than a hair. ${STYLE} Only the ship: no water, no wake, no waves, ` +
  `no cast shadow, no people, no text, no border. Fully transparent background.`;

const marker = (subject) =>
  `Game marker icon: ${subject}, seen from directly above. ${STYLE} A single centered ` +
  `object that fills most of the square image. No text, no border, no ground. Fully ` +
  `transparent background.`;

const ASSETS = {
  flagship: {
    size: '1536x512',
    transparent: true,
    prompt: ship(
      'a very long and narrow aircraft carrier whose length is five times its width, with ' +
        'a flat gray flight deck, white and yellow runway markings, a small control tower ' +
        'island on one side and a few tiny parked jets. Because the hull is so slender, ' +
        'leave empty transparent space above and below it',
    ),
  },
  frigate: {
    size: '1536x512',
    transparent: true,
    prompt: ship(
      'a sleek gray naval frigate warship with a gun turret near the bow, a radar mast ' +
        'amidships and a helipad with a painted circle at the stern',
    ),
  },
  cutter: {
    size: '1536x512',
    transparent: true,
    prompt: ship(
      'a coast guard patrol cutter with a white hull, a bold orange diagonal stripe, a ' +
        'bridge cabin and a small rescue boat on deck',
    ),
  },
  sub: {
    size: '1536x512',
    transparent: true,
    prompt: ship(
      'a surfaced military submarine with a dark navy-blue rounded hull, a conning tower ' +
        'in the middle and diving planes',
    ),
  },
  dinghy: {
    size: '1536x768',
    transparent: true,
    prompt: ship(
      'a small bright orange rigid inflatable rescue boat with gray tube sides, bench ' +
        'seats and an outboard motor at the stern',
    ),
  },
  explosion: {
    size: '1024x1024',
    transparent: true,
    prompt: marker(
      'a fiery explosion burst with bright orange and yellow flames, a white-hot center ' +
        'and a few sparks and wisps of dark smoke',
    ),
  },
  splash: {
    size: '1024x1024',
    transparent: true,
    prompt: marker(
      'a water splash where a shell landed in the sea: a round ring of white foam and ' +
        'flying droplets around a small dark-blue dip in the middle',
    ),
  },
  wreck: {
    size: '1024x1024',
    transparent: true,
    prompt: marker(
      'a thick billowing puff of dark gray and black smoke with a few glowing embers and ' +
        'small flames at its base, marking a destroyed ship section',
    ),
  },
  water: {
    size: '1024x1024',
    transparent: false,
    prompt:
      `Game board background: the surface of a deep blue open sea seen from directly above ` +
      `(top-down, no horizon). Gentle evenly spread ripples and small waves with a few thin ` +
      `streaks of white foam, medium contrast, uniform over the whole image so that game ` +
      `pieces stay readable on top. ${STYLE} No objects, no land, no boats, no text.`,
  },
  cover: {
    size: '1536x736',
    transparent: false,
    prompt:
      `Cover art for a family naval strategy game: an aircraft carrier, a gray frigate and ` +
      `an orange rescue boat sailing on a bright turquoise-blue sea under a sunny sky with ` +
      `a few puffy clouds, seen from a low three-quarter angle, with a playful sense of ` +
      `adventure. A distant water splash from a near miss. ${STYLE} No people in close-up, ` +
      `no text, no logos, no border.`,
  },
};

async function generate(name) {
  const asset = ASSETS[name];
  const headers = { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' };
  const common = {
    model,
    size: asset.size,
    quality: option('quality', 'high'),
    output_format: 'png',
    background: asset.transparent ? 'transparent' : 'opaque',
  };
  let url = 'https://api.openai.com/v1/images/generations';
  let body = { ...common, prompt: asset.prompt };

  if (reference) {
    const type = extname(reference).slice(1).replace('jpg', 'jpeg');
    const data = readFileSync(join(root, reference)).toString('base64');
    url = 'https://api.openai.com/v1/images/edits';
    body = {
      ...common,
      images: [{ image_url: `data:image/${type};base64,${data}` }],
      prompt:
        'Create a NEW, different object in exactly the same art style, rendering, lighting ' +
        'and level of detail as the reference image, at the same scale and viewing angle. ' +
        'Do not copy the object in the reference: only the style carries over.\n\n' +
        asset.prompt,
    };
  }

  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const json = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${json.error?.message ?? 'request failed'}`);
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${name}.png`);
  writeFileSync(file, Buffer.from(json.data[0].b64_json, 'base64'));
  return { file, tokens: json.usage?.total_tokens };
}

const selected = flag('all') ? Object.keys(ASSETS) : names;
const unknown = selected.filter((name) => !ASSETS[name]);
if (unknown.length || selected.length === 0) {
  console.error(unknown.length ? `Unknown assets: ${unknown.join(', ')}` : `Name assets or pass --all. Known: ${Object.keys(ASSETS).join(', ')}`);
  process.exit(1);
}
if (flag('print')) {
  for (const name of selected) console.log(`--- ${name} (${ASSETS[name].size})\n${ASSETS[name].prompt}\n`);
  process.exit(0);
}
if (!process.env.OPENAI_API_KEY) {
  console.error('OPENAI_API_KEY is not set. Run with: node --env-file=../who-is-who/.env …');
  process.exit(1);
}

let failed = 0;
for (const name of selected) {
  if (existsSync(join(outDir, `${name}.png`)) && !flag('force')) {
    console.log(`skip  ${name} (exists; use --force to regenerate)`);
    continue;
  }
  try {
    const result = await generate(name);
    console.log(`done  ${name} -> ${result.file} (${result.tokens ?? '?'} tokens)`);
  } catch (error) {
    failed++;
    console.error(`FAIL  ${name}: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
