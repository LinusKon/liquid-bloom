import {
  DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
} from 'three'

// Stops are in the order that a blade cuts across a single pour. Tiny white and
// copper filaments belong to the colour, not to the highlights on its surface.
const recipes = [
  '0:14134a 5:161164 16:192bb9 22:235ffa 27:143cbe 32:090a49 36:2f32bd 38:faebe2 39:ffa653 41:b83144 42:26105f 52:3815b5 56:491dcb 57:80dcff 59:194ded 67:0138cd 75:008bff 79:00dbff 84:39f9ff 86:fcf5db 89:618fff 90:2f3cbc 94:1c1893 100:14134a',
  '0:27074b 11:3a138e 22:9821ec 30:632ffe 33:1648f0 38:261286 42:541ccc 47:d837fc 51:fd458f 54:ffab35 55:fff2cf 57:fb4820 61:811582 66:371478 74:1c0b5f 81:381de0 85:c48bff 86:ffeafb 88:8531f7 93:7e15ac 100:27074b',
  '0:720448 9:d80859 21:ff285c 30:ed0663 37:9b075c 42:4a085a 44:8a0b77 49:f00a89 55:ff38a6 59:fe6599 61:ffd9ad 63:ff7751 68:ff304d 77:e30d56 81:c5014d 85:ff6555 86:ffd785 88:fb2274 92:d41865 100:720448',
  '0:012e40 9:012055 12:402289 19:144891 25:007697 31:00d3b3 39:36f2af 40:ffe764 41:ff6c22 45:75374c 49:004c54 51:009079 56:008c83 63:02c9a7 71:08867c 82:032d3a 85:14b392 88:feee9b 89:ff9149 92:056978 100:012e40',
  '0:401471 7:9130dd 12:f339d9 16:ff6b4a 20:c51994 24:5729ef 29:2546fe 32:a9fcff 36:00f9ff 44:05d2ef 58:0092bd 63:0259a9 72:0cdedf 76:b9ffff 79:18dee7 83:3779ff 89:4932e2 100:401471',
  '0:ad2919 8:ed4912 26:ff9b1d 41:fff186 48:fffde2 56:ffbd29 68:ed4218 74:ff8137 78:fff185 92:e95d29 100:ad2919',
  '0:678de4 9:b0a5ff 15:ece6f2 28:f5efe1 34:e4faff 46:6fd9ff 52:8183df 59:4047bd 66:8490e7 73:9e89f9 79:ffceab 83:fff5e0 94:9ad5ff 100:678de4',
  '0:321556 8:6031ae 13:ff487d 16:ff973e 19:891751 26:450672 34:37127b 45:7844ee 49:f6defe 51:b749fd 56:b81cd9 68:ff1281 78:ff5f38 82:ffb04b 85:fff7b3 92:fe2864 100:321556',

  // Rows 0–7 are also saved pour IDs. The second octave is a closed chain of
  // neighbouring wild dyes: thin complementary inclusions in much longer pools.
  // Petrol lagoon, malachite, molten citrine, vermilion.
  '0:032747 8:00426b 17:007584 22:01bdb6 27:2affce 29:cffff1 31:09cdcf 39:007796 46:042552 49:201773 51:ed5d4e 52:ffde83 53:efffe8 55:00b790 66:00d4a5 74:008c78 79:004359 83:007caa 89:12f6f4 91:a8ffe3 93:02acd5 100:032747',
  '0:003733 6:004837 11:007451 15:00c481 22:00e96b 25:94ff58 26:eaffe0 28:16ed84 36:00af62 43:00392c 47:04283b 49:004039 56:008c5c 63:00e179 69:00ac46 71:019541 73:92df1a 76:ffdc20 77:fffca8 78:ff8522 79:295b2b 85:00974a 89:02fb99 91:b7ffcd 92:05ceb2 100:003733',
  '0:7b2315 9:d24c06 14:ff9212 22:ffcb0a 29:fff436 33:fff9cc 35:ffb416 42:f66203 48:bb2f0f 52:60142a 54:692356 55:06cdac 56:b4ffd3 58:fdb513 66:ffe20b 74:ff8f05 78:ff6c07 83:ffdc3d 84:fff5b2 86:ffc501 94:eb5007 100:7b2315',
  '0:68042c 7:bc0636 13:fb1719 24:ff4304 28:ff7a03 31:ffc323 33:fff9bc 34:ffcd46 36:ff7602 41:ff450a 46:f30c22 53:a10031 58:67062a 61:bb0040 65:ff1241 71:ff482a 74:ff7346 77:ffae7b 78:fff1be 79:f44136 82:660d37 87:b70422 93:ff100f 96:dc044c 100:68042c',
  // Rhodamine, iris, lapis, mint pearl. The last pour spills into petrol.
  '0:390538 6:810447 14:d80069 19:ff087c 26:ff009c 30:ff48bd 32:ff7892 33:ffec96 34:ff6446 36:fd145f 43:8c004a 47:45054f 52:380460 56:6f018b 61:ba00b7 68:ec00a7 75:ff0c8e 78:ff6bd8 79:ffeffa 80:ff88ed 84:af0686 91:700051 96:ad0744 100:390538',
  '0:251356 6:391098 16:6326e8 22:943bff 31:beaaff 34:eceafe 36:75a7fe 42:5941da 48:2c249c 52:210f6a 58:5521b1 65:9434ea 71:d468fd 74:fff4e0 75:ff7a61 77:ae2d9b 83:4123b9 88:6f85ff 92:9cb7ff 95:5036c4 100:251356',
  '0:060c49 8:071982 15:0321de 21:0740ff 27:008cff 31:2aeaff 32:affff0 33:eaffff 35:3176fc 38:0a42cb 44:0a0a60 50:0c115d 55:091c9f 61:001bf7 68:034dff 74:04adfe 76:25ffdf 77:ddfff6 78:ffce84 79:515de4 81:2326af 86:2416dc 90:6650ff 91:9da5ff 93:244ddd 100:060c49',
  '0:092660 5:0b459f 10:0472df 17:0697f7 21:03dcf2 25:43ffce 28:d9ffe8 30:fff4d1 31:ecfff9 33:7effe4 38:09dab4 42:08bbb9 47:0079c5 53:102779 59:102289 66:3560eb 69:90baff 71:dbe8ff 72:fefff8 74:9ce9ff 79:27c8ff 83:009add 87:00d6cf 90:19ffd9 91:b2ffbb 92:00cfb8 96:06529c 100:092660',
]

export function pigmentMaps() {
  // Independent mip chains keep the recipes apart without sixteen duplicate
  // scanlines to protect each strip from its neighbours at mip four.
  const w = 2048
  const pixels = new Uint8Array(w * recipes.length * 4)
  recipes.forEach((recipe, j) => {
    const stops = recipe.split(' ').map(pair => {
      const [pos, hex] = pair.split(':')
      return [Number(pos), ...hex.match(/../g)!.map(b => parseInt(b, 16))]
    })
    const base = j * w * 4
    for (let x = 0, i = 1; x < w; x++) {
      const p = 100 * x / w
      while (p > stops[i][0]) i++
      const a = stops[i - 1], b = stops[i]
      let f = (p - a[0]) / (b[0] - a[0])
      f = f * f * (3 - 2 * f)
      for (let c = 0; c < 3; c++) pixels[base + x * 4 + c] = a[c + 1] * (1 - f) + b[c + 1] * f
      pixels[base + x * 4 + 3] = 255
    }
  })
  const pigments = new DataArrayTexture(pixels, w, 1, recipes.length)
  pigments.colorSpace = SRGBColorSpace
  const data = new Uint8Array(256 * 256 * 4)
  let state = 211983
  for (let i = 0; i < data.length; i++) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    data[i] = state & 255
  }
  const noise = new DataTexture(data, 256, 256)
  for (const map of [noise, pigments]) {
    map.wrapS = map.wrapT = RepeatWrapping
    map.magFilter = LinearFilter
    map.minFilter = LinearMipmapLinearFilter
    map.generateMipmaps = map.needsUpdate = true
  }
  return { uPigments: { value: pigments }, uNoise: { value: noise } }
}
