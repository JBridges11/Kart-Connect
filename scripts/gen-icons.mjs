import sharp from 'sharp'
import { readFileSync } from 'fs'
import { mkdirSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')

mkdirSync(path.join(root, 'assets'), { recursive: true })

// iOS icon: white background + symbol (1024x1024, no transparency)
const whiteIconSvg = readFileSync(path.join(root, 'kart-connect-app-icon-white (1).svg'))

// Android foreground: transparent background (1024x1024, has transparency)
const symbolSvg = readFileSync(path.join(root, 'kart-connect-symbol.svg'))

// Render the white-background icon for iOS
await sharp(whiteIconSvg, { density: 300 })
  .resize(1024, 1024, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
  .png()
  .toFile(path.join(root, 'assets', 'icon.png'))
console.log('✓ assets/icon.png (iOS, white bg, 1024x1024)')

// Render the transparent symbol for Android adaptive foreground
await sharp(symbolSvg, { density: 300 })
  .resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toFile(path.join(root, 'assets', 'icon-foreground.png'))
console.log('✓ assets/icon-foreground.png (Android adaptive foreground, transparent, 1024x1024)')

// Solid white background for Android adaptive background
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
})
  .png()
  .toFile(path.join(root, 'assets', 'icon-background.png'))
console.log('✓ assets/icon-background.png (Android adaptive background, #FFFFFF, 1024x1024)')

console.log('\nDone — assets ready for @capacitor/assets generate')
