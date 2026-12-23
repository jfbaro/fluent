/**
 * Stands in for the certificate half of SimpleWebAuthn (decision 0536). The library can also prove which model of
 * device made a key, by reading the certificates in its answer. Fluent asks for none (`attestationType: 'none'`), and
 * that half was most of the Worker: it is left out of the bundle, and an answer that brings certificates anyway is
 * refused. Signatures, origins and use counts are checked by the library's own code, which this does not touch.
 *
 * `CERTIFICATES_LEFT_OUT` in tools/release/sites.mjs names the packages this replaces. When a new version of the library
 * asks for a name that is not here, the build stops and says which.
 */
class Refused {
  constructor() {
    throw new Error('Fluent reads no certificates');
  }
}

export {
  Refused as AuthorityKeyIdentifierExtension,
  Refused as BasicConstraints,
  Refused as BasicConstraintsExtension,
  Refused as Certificate,
  Refused as CRLDistributionPointsExtension,
  Refused as ExtendedKeyUsage,
  Refused as KeyDescription,
  Refused as KeyUsagesExtension,
  Refused as RSAPublicKey,
  Refused as SubjectAlternativeName,
  Refused as SubjectKeyIdentifierExtension,
  Refused as X509Certificate,
  Refused as X509ChainBuilder,
  Refused as X509Crl
};

/** Made as the signature reader loads, to name five algorithms nothing here looks up */
export class AlgorithmIdentifier {}

/** Compared only with what was read from a certificate, so nothing ever equals them */
export const KeyUsageFlags = {};
export const id_ce_basicConstraints = Symbol();
export const id_ce_extKeyUsage = Symbol();
export const id_ce_keyDescription = Symbol();
export const id_ce_subjectAltName = Symbol();
export const id_ml_dsa_44 = Symbol();
export const id_ml_dsa_65 = Symbol();
export const id_ml_dsa_87 = Symbol();
export const id_rsaEncryption = Symbol();
export const id_sha1WithRSAEncryption = Symbol();
export const id_sha256WithRSAEncryption = Symbol();
export const id_sha384WithRSAEncryption = Symbol();
export const id_sha512WithRSAEncryption = Symbol();
