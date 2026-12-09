//! The crypto primitives the app plugs in, and the passcode and hex rules built on them.
//!
//! The core holds the rules (message formats, hex, constant-time compare, passcode alphabet); the app supplies the
//! primitives through [`Crypto`], so this crate needs no crypto dependency. An app that already ships `hmac` + `sha2`
//! (Clausarium does) implements `hmac_sha256` with them; [`self_check`] proves the implementation against RFC 4231
//! before the app trusts it. New Rust dependencies in this repo need the owner's OK (AGENTS.md).

/// Primitives supplied by the app.
pub trait Crypto {
    /// HMAC-SHA256 of `msg` with `key`. `None` only when the primitive cannot run.
    fn hmac_sha256(&self, key: &[u8], msg: &[u8]) -> Option<[u8; 32]>;
    /// Fill `out` from a cryptographic random source. `false` when none is available.
    fn fill_random(&self, out: &mut [u8]) -> bool;
    /// Optional: seal a new passcode so the admin can copy it later (Clausarium: XChaCha20-Poly1305, key from
    /// HKDF-SHA256(secret, salt "clausarium-share-pass-v1", info "passcode-enc"), aad `u-<id>`, `<nonce_hex>.<ct_hex>`).
    /// The default keeps no admin copy: the passcode is then shown once and never again.
    fn seal_passcode(&self, _secret: &str, _aad: &str, _passcode: &str) -> Option<String> {
        None
    }
    /// Optional: open what [`Crypto::seal_passcode`] sealed.
    fn open_passcode(&self, _secret: &str, _aad: &str, _sealed: &str) -> Option<String> {
        None
    }
}

/// Passcode alphabet: no look-alikes (0/O, 1/l/I/i).
pub const PASSCODE_ALPHABET: &[u8] = b"abcdefghjkmnpqrstuvwxyz23456789";
/// Passcode length people type.
pub const PASSCODE_LEN: usize = 12;

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn unhex(s: &str) -> Option<Vec<u8>> {
    if !s.len().is_multiple_of(2) {
        return None;
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok())
        .collect()
}

/// Equal without an early exit on the first different byte.
pub fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// MAC of a text message keyed by the access-file secret (the secret's bytes, as Clausarium does).
pub fn mac(c: &dyn Crypto, secret: &str, msg: &str) -> Option<[u8; 32]> {
    c.hmac_sha256(secret.as_bytes(), msg.as_bytes())
}

/// Stored passcode hash: hex(HMAC-SHA256(secret, "pass:" + passcode)). Empty when the primitive fails.
pub fn hash_passcode(c: &dyn Crypto, secret: &str, passcode: &str) -> String {
    mac(c, secret, &format!("pass:{passcode}"))
        .map(|m| hex(&m))
        .unwrap_or_default()
}

/// The passcode matches the stored hash (constant-time compare). An empty passcode never matches.
pub fn passcode_matches(c: &dyn Crypto, secret: &str, passcode: &str, stored: &str) -> bool {
    if passcode.is_empty() {
        return false;
    }
    match (mac(c, secret, &format!("pass:{passcode}")), unhex(stored)) {
        (Some(m), Some(want)) => ct_eq(&m, &want),
        _ => false,
    }
}

/// A new passcode people can type: [`PASSCODE_LEN`] characters from [`PASSCODE_ALPHABET`]. Rejection sampling keeps
/// every character equally likely (Clausarium's `byte % 31` had a small bias; same shape, so old passcodes still work).
pub fn new_passcode(c: &dyn Crypto) -> Option<String> {
    let n = PASSCODE_ALPHABET.len();
    let limit = 256 - (256 % n);
    let mut out = String::with_capacity(PASSCODE_LEN);
    let mut guard = 0;
    while out.len() < PASSCODE_LEN {
        guard += 1;
        if guard > 64 {
            return None;
        }
        let mut buf = [0u8; 32];
        if !c.fill_random(&mut buf) {
            return None;
        }
        for b in buf {
            if (b as usize) < limit && out.len() < PASSCODE_LEN {
                out.push(PASSCODE_ALPHABET[b as usize % n] as char);
            }
        }
    }
    Some(out)
}

/// A fresh access-file secret: 32 random bytes as hex.
pub fn new_secret(c: &dyn Crypto) -> Option<String> {
    let mut b = [0u8; 32];
    c.fill_random(&mut b).then(|| hex(&b))
}

/// True for a string shaped like a generated passcode (used by tests and by apps checking pasted input).
pub fn is_passcode_shape(s: &str) -> bool {
    s.len() == PASSCODE_LEN && s.bytes().all(|b| PASSCODE_ALPHABET.contains(&b))
}

/// RFC 4231 test case 2 (key "Jefe").
const RFC4231_2: &str = "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843";

/// Prove the app's primitives before use: HMAC-SHA256 against RFC 4231, random bytes are not all zero, and a sealed
/// passcode (when the app keeps admin copies) opens to itself and not under another aad.
pub fn self_check(c: &dyn Crypto) -> Result<(), String> {
    let got = c.hmac_sha256(b"Jefe", b"what do ya want for nothing?").map(|m| hex(&m));
    if got.as_deref() != Some(RFC4231_2) {
        return Err("hmac_sha256 does not match RFC 4231 test case 2".into());
    }
    let mut r = [0u8; 32];
    if !c.fill_random(&mut r) || r.iter().all(|b| *b == 0) {
        return Err("fill_random gave no random bytes".into());
    }
    if let Some(sealed) = c.seal_passcode("self-check-secret", "u-check", "abcdefghjkmn") {
        if c.open_passcode("self-check-secret", "u-check", &sealed).as_deref() != Some("abcdefghjkmn") {
            return Err("open_passcode does not return what seal_passcode sealed".into());
        }
        if c.open_passcode("self-check-secret", "u-other", &sealed).is_some() {
            return Err("open_passcode opened a passcode sealed for another person".into());
        }
    }
    Ok(())
}
