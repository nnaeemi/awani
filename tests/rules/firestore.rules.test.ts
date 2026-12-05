import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  setLogLevel,
  where,
  type Firestore,
} from 'firebase/firestore';

// Denied requests are the point of most tests; don't log each one.
setLogLevel('silent');

// Collections the old template exposed. None of them may be readable or
// writable from the browser any more.
const PRIVATE_COLLECTIONS = [
  'orders',
  'payments',
  'adminProfiles',
  'googleCalendarTokens',
  'availabilityBlocks',
  'scheduledCalls',
  'pages',
  'publishedPages',
  'pageVersions',
  'newsletterSubscriptions',
];

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-awani',
    firestore: { rules: readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'products/poncho'), { name: 'Poncho', isActive: true, price: 32400 });
    await setDoc(doc(db, 'products/retired'), { name: 'Old piece', isActive: false, price: 100 });
    for (const name of PRIVATE_COLLECTIONS) {
      await setDoc(doc(db, `${name}/existing`), { email: 'customer@example.com' });
    }
  });
});

// Run each check as a signed-out visitor and as a signed-in user, since
// signing in must not unlock anything.
const visitors: Array<[string, () => Firestore]> = [
  ['anonymous visitor', () => env.unauthenticatedContext().firestore()],
  ['signed-in user', () => env.authenticatedContext('someone', { email: 'someone@example.com' }).firestore()],
];

describe.each(visitors)('products, as %s', (_label, getDb) => {
  it('can read an active product', async () => {
    await assertSucceeds(getDoc(doc(getDb(), 'products/poncho')));
  });

  it('can list active products', async () => {
    await assertSucceeds(getDocs(query(collection(getDb(), 'products'), where('isActive', '==', true))));
  });

  it('cannot read an inactive product', async () => {
    await assertFails(getDoc(doc(getDb(), 'products/retired')));
  });

  it('cannot list products without filtering to active ones', async () => {
    await assertFails(getDocs(collection(getDb(), 'products')));
  });

  it('cannot create a product', async () => {
    await assertFails(setDoc(doc(getDb(), 'products/new'), { name: 'Fake', isActive: true, price: 1 }));
  });

  it('cannot change a product price', async () => {
    await assertFails(setDoc(doc(getDb(), 'products/poncho'), { price: 1 }, { merge: true }));
  });

  it('cannot delete a product', async () => {
    await assertFails(deleteDoc(doc(getDb(), 'products/poncho')));
  });
});

describe.each(visitors)('private collections, as %s', (_label, getDb) => {
  it.each(PRIVATE_COLLECTIONS)('cannot read a document in %s', async (name) => {
    await assertFails(getDoc(doc(getDb(), `${name}/existing`)));
  });

  it.each(PRIVATE_COLLECTIONS)('cannot list %s', async (name) => {
    await assertFails(getDocs(collection(getDb(), name)));
  });

  it.each(PRIVATE_COLLECTIONS)('cannot write to %s', async (name) => {
    await assertFails(setDoc(doc(getDb(), `${name}/new`), { hacked: true }));
  });

  it.each(PRIVATE_COLLECTIONS)('cannot delete from %s', async (name) => {
    await assertFails(deleteDoc(doc(getDb(), `${name}/existing`)));
  });
});
