/** Whether an ignored file is likely to hold passwords or keys, going by its name. */
export const mayHoldSecrets = (path: string): boolean =>
  /(^|\/)\.env|\.(pem|key|p12|pfx|keystore)$|secret|credential|password|token|(^|\/)\.(npmrc|netrc|pypirc)$/i.test(
    path,
  );
