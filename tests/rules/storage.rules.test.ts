import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, listAll, ref, uploadString, type FirebaseStorage } from 'firebase/storage';

const BUCKET = 'gs://demo-awani.appspot.com';

const PUBLIC_FILES = ['content/published/home.json', 'images/poncho1.jpg'];

// Paths the old template left open, plus a made-up one to prove the
// catch-all denies anything not listed.
const PRIVATE_FILES = [
  'content/pages/home.json',
  'content/backups/home.json',
  'newsletters/issue.html',
  'email-templates/welcome.html',
  'newsletter-templates/weekly.html',
  'clients/awani/published/home.json',
  'users/someone/file.txt',
  'anything-else/file.txt',
];

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-awani',
    storage: { rules: readFileSync(resolve(__dirname, '../../storage.rules'), 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const storage = ctx.storage(BUCKET);
    for (const path of [...PUBLIC_FILES, ...PRIVATE_FILES]) {
      await uploadString(ref(storage, path), 'original');
    }
  });
});

// The old rules trusted these emails. Signing in as one must not unlock anything.
const visitors: Array<[string, () => FirebaseStorage]> = [
  ['anonymous visitor', () => env.unauthenticatedContext().storage(BUCKET)],
  ['user signed in with an old admin email', () =>
    env.authenticatedContext('someone', { email: 'christina@awani.earth' }).storage(BUCKET)],
];

describe.each(visitors)('storage, as %s', (_label, getStorage) => {
  it.each(PUBLIC_FILES)('can read %s', async (path) => {
    await assertSucceeds(getBytes(ref(getStorage(), path)));
  });

  it.each(PUBLIC_FILES)('cannot overwrite %s', async (path) => {
    await assertFails(uploadString(ref(getStorage(), path), 'defaced'));
  });

  it.each(PUBLIC_FILES)('cannot delete %s', async (path) => {
    await assertFails(deleteObject(ref(getStorage(), path)));
  });

  it.each(PRIVATE_FILES)('cannot read %s', async (path) => {
    await assertFails(getBytes(ref(getStorage(), path)));
  });

  it.each(PRIVATE_FILES)('cannot write %s', async (path) => {
    await assertFails(uploadString(ref(getStorage(), path), 'uploaded'));
  });

  // The live site only fetches files by name; listing would reveal every
  // file name in the bucket.
  it.each(['', 'content/published', 'images', 'content'])('cannot list "%s"', async (path) => {
    await assertFails(listAll(ref(getStorage(), path)));
  });
});
