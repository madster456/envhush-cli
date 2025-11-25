# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2025-11-25

### Added
- Initial release
- End-to-end encryption for .env files
- Secure link sharing with auto-expiration
- CLI authentication with `--login`
- Free features: 48-hour expiry, unlimited shares
- Pro features: `--burn` (one-time view), `--password` protection, extended expiry
- `--help` command for usage instructions
- Support for .env and .env.local files
- Automatic token storage for authenticated sessions

### Security
- TweetNaCl (NaCl/libsodium) encryption
- Decryption keys never sent to server
- Password hashing with bcrypt
- Auto-expiring encrypted data storage

