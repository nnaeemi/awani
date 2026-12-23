// Runs before "firebase deploy" touches the old Cloud Functions in functions/.
//
// Those functions are the December 2025 site's backend and are being retired
// (the AWANI server in server/ replaces them). A plain "firebase deploy" from
// this branch would otherwise push all 19 of them again, including ones that
// take prices from the browser. Deploying the security rules is unaffected:
//
//   npx firebase deploy --only firestore:rules,storage --project awani-e8e87
//
// To deploy the old functions on purpose, set ALLOW_LEGACY_FUNCTIONS_DEPLOY=yes.

if (process.env.ALLOW_LEGACY_FUNCTIONS_DEPLOY !== 'yes') {
  console.error(
    [
      '',
      'Stopped: this would redeploy the old Firebase functions, which are being retired.',
      'To deploy only the security rules, run:',
      '  npx firebase deploy --only firestore:rules,storage --project awani-e8e87',
      'To deploy the old functions on purpose, set ALLOW_LEGACY_FUNCTIONS_DEPLOY=yes.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}
