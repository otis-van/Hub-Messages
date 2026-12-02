/**
 * Build a plain desktop Chrome user agent from the bundled Chromium version,
 * with no "Electron/x" or app tokens, so services like WhatsApp Web accept it.
 */
const chromeMajor = process.versions.chrome.split('.')[0]

function platformToken(): string {
  switch (process.platform) {
    case 'darwin':
      return 'Macintosh; Intel Mac OS X 10_15_7'
    case 'win32':
      return 'Windows NT 10.0; Win64; x64'
    default:
      return 'X11; Linux x86_64'
  }
}

export const CHROME_USER_AGENT = `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`

/** Client-hint brands matching the UA above (replaces Electron's default list). */
export const SEC_CH_UA = `"Chromium";v="${chromeMajor}", "Google Chrome";v="${chromeMajor}", "Not_A Brand";v="99"`
