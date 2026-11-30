// Made by tools/patterns.js (npm run patterns) from the private patterns: what anyone may see of each design before signing in.
// Don't edit by hand. Nothing past the first rounds belongs here; tests/crochet.test.mjs checks that.
export const PEEKS = [
 {
  "id": "loreng-soldier",
  "name": "Loreng Soldier",
  "blurb": "A little soldier in loreng (camouflage) with a big floppy beret. Make it small for a bag, or medium to stand on a desk.",
  "level": "Easy to intermediate",
  "pick": "Size",
  "start": "medium",
  "versions": [
   {
    "id": "small",
    "name": "Small",
    "size": "about 11 cm tall",
    "time": "4 to 6 hours",
    "first": {
     "name": "Legs and boots",
     "make": 2,
     "hook": "2.5 mm",
     "intro": "From the sole up: a black boot, then loreng trousers. Both legs are the same, and the body carries on from the second one.",
     "rows": [
      {
       "label": "R1",
       "do": "6 sc in magic ring",
       "st": 6,
       "yarn": "black",
       "changed": true
      },
      {
       "label": "R2",
       "do": "inc x 6",
       "st": 12,
       "yarn": "black",
       "changed": false
      },
      {
       "label": "R3",
       "do": "sc in each st",
       "st": 12,
       "yarn": "black",
       "changed": false,
       "lead": "In <b>BLO</b>:",
       "note": "This ridge is the edge of the sole."
      }
     ]
    },
    "rounds": 77,
    "inside": [
     {
      "name": "Legs and boots",
      "make": 2
     },
     {
      "name": "Body"
     },
     {
      "name": "Head"
     },
     {
      "name": "Belt"
     },
     {
      "name": "Collar"
     },
     {
      "name": "Arms",
      "make": 2
     },
     {
      "name": "Ears",
      "make": 2
     },
     {
      "name": "Beret"
     },
     {
      "name": "Badge"
     },
     {
      "name": "Put it all together"
     }
    ]
   },
   {
    "id": "medium",
    "name": "Medium",
    "size": "about 15 cm tall",
    "time": "7 to 9 hours",
    "first": {
     "name": "Legs and boots",
     "make": 2,
     "hook": "2.5 mm",
     "intro": "From the sole up: a black boot, then loreng trousers. Both legs are the same, and the body carries on from the second one.",
     "rows": [
      {
       "label": "R1",
       "do": "6 sc in magic ring",
       "st": 6,
       "yarn": "black",
       "changed": true
      },
      {
       "label": "R2",
       "do": "inc x 6",
       "st": 12,
       "yarn": "black",
       "changed": false
      },
      {
       "label": "R3",
       "do": "(sc, inc) x 6",
       "st": 18,
       "yarn": "black",
       "changed": false
      }
     ]
    },
    "rounds": 115,
    "inside": [
     {
      "name": "Legs and boots",
      "make": 2
     },
     {
      "name": "Body"
     },
     {
      "name": "Head"
     },
     {
      "name": "Belt"
     },
     {
      "name": "Collar"
     },
     {
      "name": "Arms",
      "make": 2
     },
     {
      "name": "Ears",
      "make": 2
     },
     {
      "name": "Beret"
     },
     {
      "name": "Badge"
     },
     {
      "name": "Put it all together"
     }
    ]
   }
  ],
  "yarns": [
   {
    "id": "loreng",
    "name": "Loreng",
    "hex": "#3c8a5e",
    "mix": [
     "#3c8a5e",
     "#1f5a46",
     "#b9cf52",
     "#75625f"
    ],
    "need": {
     "small": "7 g (about 18 m)",
     "medium": "15 g (about 38 m)"
    }
   },
   {
    "id": "green",
    "name": "Dark green",
    "hex": "#25492f",
    "need": {
     "small": "7 g (about 18 m)",
     "medium": "12 g (about 32 m)"
    }
   },
   {
    "id": "skin",
    "name": "Skin",
    "hex": "#f3dec4",
    "need": {
     "small": "7 g (about 18 m)",
     "medium": "12 g (about 32 m)"
    }
   },
   {
    "id": "black",
    "name": "Black",
    "hex": "#26242e",
    "need": {
     "small": "2 g (about 4 m)",
     "medium": "3 g (about 8 m)"
    }
   },
   {
    "id": "yellow",
    "name": "Yellow",
    "hex": "#e5b420",
    "need": {
     "small": "under 1 g (about 1 m)",
     "medium": "1 g (about 2 m)"
    }
   }
  ],
  "yarnNote": "5-ply milk cotton, or a DK (8-ply) cotton blend. Loreng is a multicolour camouflage yarn; pick one with short colour changes. Amounts are a little generous so you don't run out.",
  "tools": [
   {
    "text": "<b>2.5 mm hook</b> for everything, in both sizes"
   },
   {
    "text": "<b>6 mm safety eyes</b>, one pair",
    "only": "small"
   },
   {
    "text": "<b>8 mm safety eyes</b>, one pair",
    "only": "medium"
   },
   {
    "text": "Fibrefill, about 10 g",
    "only": "small"
   },
   {
    "text": "Fibrefill, about 25 g",
    "only": "medium"
   },
   {
    "text": "About 50 cm of light green yarn or embroidery thread, for the shirt front"
   },
   {
    "text": "Yarn needle, scissors, pins and 2 stitch markers"
   },
   {
    "text": "2 circles of card or thin plastic, 1 cm wide, so the boots stand flat (optional)",
    "only": "small"
   },
   {
    "text": "2 circles of card or thin plastic, 2 cm wide, so the boots stand flat (optional)",
    "only": "medium"
   },
   {
    "text": "Key ring or ball chain (optional)",
    "only": "small"
   }
  ],
  "gauge": "10 sc and 11 rounds = about 4 cm, worked tight. Hold the piece to the light: if you can see the stuffing side through the stitches, go down half a hook size. Want it bigger still? Use thicker yarn and a bigger hook; the counts stay the same.",
  "art": {
   "finished": {
    "small": "<svg class=\"cr-art cr-hero cr-pair\" viewBox=\"0 -66 728 736\" role=\"img\" aria-label=\"The finished soldier: loreng uniform, dark green beret with a yellow badge, black boots. Small is 11 cm tall, medium 15 cm\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern><pattern id=\"@@-m\" width=\"176\" height=\"117\" patternUnits=\"userSpaceOnUse\"><rect width=\"176\" height=\"117\" fill=\"var(--y-loreng-1)\"/><path d=\"M32 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 13l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M48 13l8 7 8-7v13l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M32 26l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M128 26l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M96 39l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 39l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M144 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M-32 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M48 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M112 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M0 65l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M80 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M16 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/></pattern>\n    <pattern id=\"@@-n\" href=\"#@@-m\" patternTransform=\"translate(48 52)\"/></defs><defs><g id=\"@@-d\"><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-m)\"/><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-n)\"/><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M250 276V374\" fill=\"none\" stroke=\"var(--y-loreng-3)\" stroke-width=\"6\" stroke-linecap=\"round\" stroke-dasharray=\"11 4\"/>\n    <path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--cr-line)\" stroke-width=\"19\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--y-green)\" stroke-width=\"14\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"#fff\" stroke-opacity=\".2\" stroke-width=\"7\" stroke-dasharray=\"5 9\"/>\n    <g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-m)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><g transform=\"translate(500 0) scale(-1 1)\"><g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-n)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g></g><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-m)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-n)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"var(--y-skin)\"/><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/><g transform=\"translate(108 0)\"><circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/></g>\n    <path d=\"M223 208C234 225 264 226 278 207\" fill=\"none\" stroke=\"var(--y-black)\" stroke-width=\"5\" stroke-linecap=\"round\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"var(--y-green)\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M78 122C120 74 250 0 388 18\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M92 136C150 96 280 40 396 54\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/>\n    <path d=\"M100 138C196 152 314 126 393 84\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".28\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M110 153C200 168 320 143 385 104\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g fill=\"var(--y-yellow)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><g fill=\"var(--y-yellow)\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><circle cx=\"346\" cy=\"58\" r=\"13\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".2\" stroke-width=\"3\"/><circle cx=\"346\" cy=\"58\" r=\"4.5\" fill=\"#000\" fill-opacity=\".5\"/></g></defs><g><g transform=\"translate(-36 164.2) scale(0.73)\"><use href=\"#@@-d\"/></g><text class=\"cr-words\" style=\"font-size:38px\" x=\"146.5\" y=\"656\" text-anchor=\"middle\">11 cm</text></g><g opacity=\".28\"><g transform=\"translate(272 0.0) scale(1)\"><use href=\"#@@-d\"/></g><text class=\"cr-words\" style=\"font-size:38px\" x=\"522\" y=\"656\" text-anchor=\"middle\">15 cm</text></g></svg>",
    "medium": "<svg class=\"cr-art cr-hero cr-pair\" viewBox=\"0 -66 728 736\" role=\"img\" aria-label=\"The finished soldier: loreng uniform, dark green beret with a yellow badge, black boots. Small is 11 cm tall, medium 15 cm\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern><pattern id=\"@@-m\" width=\"176\" height=\"117\" patternUnits=\"userSpaceOnUse\"><rect width=\"176\" height=\"117\" fill=\"var(--y-loreng-1)\"/><path d=\"M32 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 13l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M48 13l8 7 8-7v13l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M32 26l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M128 26l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M96 39l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 39l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M144 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M-32 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M48 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M112 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M0 65l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M80 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M16 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/></pattern>\n    <pattern id=\"@@-n\" href=\"#@@-m\" patternTransform=\"translate(48 52)\"/></defs><defs><g id=\"@@-d\"><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-m)\"/><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-n)\"/><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M250 276V374\" fill=\"none\" stroke=\"var(--y-loreng-3)\" stroke-width=\"6\" stroke-linecap=\"round\" stroke-dasharray=\"11 4\"/>\n    <path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--cr-line)\" stroke-width=\"19\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--y-green)\" stroke-width=\"14\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"#fff\" stroke-opacity=\".2\" stroke-width=\"7\" stroke-dasharray=\"5 9\"/>\n    <g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-m)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><g transform=\"translate(500 0) scale(-1 1)\"><g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-n)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g></g><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-m)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-n)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"var(--y-skin)\"/><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/><g transform=\"translate(108 0)\"><circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/></g>\n    <path d=\"M223 208C234 225 264 226 278 207\" fill=\"none\" stroke=\"var(--y-black)\" stroke-width=\"5\" stroke-linecap=\"round\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"var(--y-green)\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M78 122C120 74 250 0 388 18\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M92 136C150 96 280 40 396 54\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/>\n    <path d=\"M100 138C196 152 314 126 393 84\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".28\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M110 153C200 168 320 143 385 104\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g fill=\"var(--y-yellow)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><g fill=\"var(--y-yellow)\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><circle cx=\"346\" cy=\"58\" r=\"13\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".2\" stroke-width=\"3\"/><circle cx=\"346\" cy=\"58\" r=\"4.5\" fill=\"#000\" fill-opacity=\".5\"/></g></defs><g opacity=\".28\"><g transform=\"translate(-36 164.2) scale(0.73)\"><use href=\"#@@-d\"/></g><text class=\"cr-words\" style=\"font-size:38px\" x=\"146.5\" y=\"656\" text-anchor=\"middle\">11 cm</text></g><g><g transform=\"translate(272 0.0) scale(1)\"><use href=\"#@@-d\"/></g><text class=\"cr-words\" style=\"font-size:38px\" x=\"522\" y=\"656\" text-anchor=\"middle\">15 cm</text></g></svg>"
   },
   "plain": {
    "all": "<svg class=\"cr-art cr-hero\" viewBox=\"46 -66 408 682\" role=\"img\" aria-label=\"The finished soldier: loreng uniform, dark green beret with a yellow badge, black boots\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern><pattern id=\"@@-m\" width=\"176\" height=\"117\" patternUnits=\"userSpaceOnUse\"><rect width=\"176\" height=\"117\" fill=\"var(--y-loreng-1)\"/><path d=\"M32 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 0l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 13l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M48 13l8 7 8-7v13l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M32 26l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M128 26l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M96 39l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 39l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-3)\"/><path d=\"M144 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M-32 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M48 52l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M112 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M0 65l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M80 65l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M0 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M80 78l8 7 8-7l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M112 91l8 7 8-7l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M128 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-2)\"/><path d=\"M16 104l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/><path d=\"M16 -13l8 7 8-7l8 7 8-7v13l-8 7-8-7l-8 7-8-7z\" fill=\"var(--y-loreng-4)\"/></pattern>\n    <pattern id=\"@@-n\" href=\"#@@-m\" patternTransform=\"translate(48 52)\"/></defs><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-m)\"/><path d=\"M160 374C155 396 150 418 151 448 153 486 157 524 160 560H243C247 524 249 484 250 452 251 484 253 524 257 560H340C343 524 347 486 349 448 350 418 345 396 340 374Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"var(--y-black)\"/><path d=\"M159 551C150 567 146 588 153 598 160 607 239 607 247 598 253 588 251 567 244 551 218 559 185 559 159 551Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-n)\"/><path d=\"M206 252C182 258 164 274 160 300 157 326 159 352 160 380H340C341 352 343 326 340 300 336 274 318 258 294 252Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M250 276V374\" fill=\"none\" stroke=\"var(--y-loreng-3)\" stroke-width=\"6\" stroke-linecap=\"round\" stroke-dasharray=\"11 4\"/>\n    <path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--cr-line)\" stroke-width=\"19\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"var(--y-green)\" stroke-width=\"14\"/><path d=\"M160 374C205 388 295 388 340 374\" fill=\"none\" stroke-linecap=\"round\" stroke=\"#fff\" stroke-opacity=\".2\" stroke-width=\"7\" stroke-dasharray=\"5 9\"/>\n    <g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-m)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><g transform=\"translate(500 0) scale(-1 1)\"><g transform=\"translate(176 292) rotate(25)\"><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"var(--y-skin)\"/><path d=\"M-23 112C-27 142-19 166 0 166 19 166 27 142 23 112Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-n)\"/><path d=\"M-30 2C-30-24 30-24 30 2L28 122C10 128-10 128-28 122Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g></g><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-m)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-n)\"/><path d=\"M249 262C232 262 214 258 199 249 189 256 181 266 178 277 194 292 213 303 233 312 239 298 245 282 249 270Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(500 0) scale(-1 1)\"><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"var(--y-skin)\"/><path d=\"M150 144C126 138 100 150 100 173 100 194 126 206 150 200Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"var(--y-skin)\"/><path d=\"M250 48C324 48 375 97 375 157 375 216 322 258 250 258 178 258 125 216 125 157 125 97 176 48 250 48Z\" fill=\"url(#@@-v)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/><g transform=\"translate(108 0)\"><circle cx=\"196\" cy=\"182\" r=\"17\" fill=\"var(--y-black)\"/><circle cx=\"191\" cy=\"176\" r=\"5\" fill=\"#fff\"/></g>\n    <path d=\"M223 208C234 225 264 226 278 207\" fill=\"none\" stroke=\"var(--y-black)\" stroke-width=\"5\" stroke-linecap=\"round\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"var(--y-green)\"/><path d=\"M110 153C86 156 60 146 57 121 55 92 98 47 162 13 224-20 300-53 352-42 392-33 409 14 404 57 402 83 396 97 385 104 320 143 200 168 110 153Z\" fill=\"url(#@@-w)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M78 122C120 74 250 0 388 18\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M92 136C150 96 280 40 396 54\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".13\" stroke-width=\"3\" stroke-linecap=\"round\"/>\n    <path d=\"M100 138C196 152 314 126 393 84\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".28\" stroke-width=\"4\" stroke-linecap=\"round\"/><path d=\"M110 153C200 168 320 143 385 104\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g fill=\"var(--y-yellow)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><g fill=\"var(--y-yellow)\"><circle cx=\"363.0\" cy=\"58.0\" r=\"10\"/><circle cx=\"359.0\" cy=\"68.9\" r=\"10\"/><circle cx=\"349.0\" cy=\"74.7\" r=\"10\"/><circle cx=\"337.5\" cy=\"72.7\" r=\"10\"/><circle cx=\"330.0\" cy=\"63.8\" r=\"10\"/><circle cx=\"330.0\" cy=\"52.2\" r=\"10\"/><circle cx=\"337.5\" cy=\"43.3\" r=\"10\"/><circle cx=\"349.0\" cy=\"41.3\" r=\"10\"/><circle cx=\"359.0\" cy=\"47.1\" r=\"10\"/></g><circle cx=\"346\" cy=\"58\" r=\"13\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".2\" stroke-width=\"3\"/><circle cx=\"346\" cy=\"58\" r=\"4.5\" fill=\"#000\" fill-opacity=\".5\"/></svg>"
   }
  }
 },
 {
  "id": "spider-gwen",
  "name": "Spider-Gwen",
  "blurb": "A chibi amigurumi with a big rolled hood. Make just the head as a charm, or add the little body.",
  "level": "Intermediate",
  "versions": [
   {
    "id": "head",
    "name": "Head only",
    "size": "about 9 cm wide, 7.5 cm tall",
    "time": "4 to 5 hours",
    "first": {
     "name": "Head",
     "hook": "2.5 mm",
     "intro": "A ball that's a bit wider than it's tall. The magic ring is the top of the head. Most of it hides in the hood, so only the front has to look perfect.",
     "rows": [
      {
       "label": "R1",
       "do": "6 sc in magic ring",
       "st": 6,
       "yarn": "white",
       "changed": true
      },
      {
       "label": "R2",
       "do": "inc x 6",
       "st": 12,
       "yarn": "white",
       "changed": false
      },
      {
       "label": "R3",
       "do": "(sc, inc) x 6",
       "st": 18,
       "yarn": "white",
       "changed": false
      }
     ]
    },
    "rounds": 52,
    "inside": [
     {
      "name": "Head"
     },
     {
      "name": "Eyes",
      "make": 2
     },
     {
      "name": "Hood"
     },
     {
      "name": "Put the head together"
     },
     {
      "name": "Finish as a charm"
     }
    ]
   },
   {
    "id": "body",
    "name": "With body",
    "size": "about 9 cm wide, 13 cm tall",
    "time": "7 to 9 hours",
    "first": {
     "name": "Head",
     "hook": "2.5 mm",
     "intro": "A ball that's a bit wider than it's tall. The magic ring is the top of the head. Most of it hides in the hood, so only the front has to look perfect.",
     "rows": [
      {
       "label": "R1",
       "do": "6 sc in magic ring",
       "st": 6,
       "yarn": "white",
       "changed": true
      },
      {
       "label": "R2",
       "do": "inc x 6",
       "st": 12,
       "yarn": "white",
       "changed": false
      },
      {
       "label": "R3",
       "do": "(sc, inc) x 6",
       "st": 18,
       "yarn": "white",
       "changed": false
      }
     ]
    },
    "rounds": 98,
    "inside": [
     {
      "name": "Head"
     },
     {
      "name": "Eyes",
      "make": 2
     },
     {
      "name": "Hood"
     },
     {
      "name": "Put the head together"
     },
     {
      "name": "Legs and shoes",
      "make": 2
     },
     {
      "name": "Body"
     },
     {
      "name": "Arms",
      "make": 2
     },
     {
      "name": "Put it all together"
     }
    ]
   }
  ],
  "yarns": [
   {
    "id": "white",
    "name": "White",
    "hex": "#f6f3ee",
    "need": {
     "head": "20 g (about 55 m)",
     "body": "25 g (about 65 m)"
    }
   },
   {
    "id": "magenta",
    "name": "Magenta",
    "hex": "#b4276d",
    "need": {
     "head": "4 g (about 10 m)",
     "body": "5 g (about 12 m)"
    }
   },
   {
    "id": "teal",
    "name": "Teal",
    "hex": "#1b98a3",
    "need": {
     "head": "2 g (about 4 m)",
     "body": "3 g (about 7 m)"
    }
   },
   {
    "id": "black",
    "name": "Black",
    "hex": "#26242e",
    "need": {
     "body": "4 g (about 9 m)"
    }
   }
  ],
  "yarnNote": "DK (8-ply) cotton blend or 5-ply milk cotton. Amounts are a little generous so you don't run out.",
  "tools": [
   {
    "text": "<b>2.5 mm hook</b> for everything except the eyes"
   },
   {
    "text": "<b>2.0 mm hook</b> for the eyes, so they come out crisp"
   },
   {
    "text": "Fibrefill, about 15 g",
    "only": "head"
   },
   {
    "text": "Fibrefill, about 20 g",
    "only": "body"
   },
   {
    "text": "Yarn needle and scissors"
   },
   {
    "text": "1 stitch marker for the rounds, and 6 pins or spare markers"
   },
   {
    "text": "Key ring or ball chain (optional)",
    "only": "head"
   },
   {
    "text": "One pipe cleaner to stiffen the neck (optional; leave it out for a small child)",
    "only": "body"
   }
  ],
  "gauge": "10 sc and 11 rounds = about 4 cm, worked tight. Hold the piece to the light: if you can see the stuffing side through the stitches, go down half a hook size. Thicker yarn and a bigger hook just make a bigger doll; the counts stay the same.",
  "art": {
   "finished": {
    "head": "<svg class=\"cr-art cr-hero\" viewBox=\"40 -22 520 440\" role=\"img\" aria-label=\"The finished head in its hood\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern></defs><circle cx=\"300\" cy=\"4\" r=\"13\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"5\"/><clipPath id=\"@@-o\"><path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\"/></clipPath>\n    <path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\" fill=\"var(--y-magenta)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g clip-path=\"url(#@@-o)\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"4\"><path d=\"M300 245L600.0 245.0M300 245L592.5 294.0M300 245L570.3 340.5M300 245L534.5 382.2M300 245L487.0 417.0M300 245L430.2 443.2M300 245L366.8 459.5M300 245L300.0 465.0M300 245L233.2 459.5M300 245L169.8 443.2M300 245L113.0 417.0M300 245L65.5 382.2M300 245L29.7 340.5M300 245L7.5 294.0M300 245L0.0 245.0M300 245L7.5 196.0M300 245L29.7 149.5M300 245L65.5 107.8M300 245L113.0 73.0M300 245L169.8 46.8M300 245L233.2 30.5M300 245L300.0 25.0M300 245L366.8 30.5M300 245L430.2 46.8M300 245L487.0 73.0M300 245L534.5 107.8M300 245L570.3 149.5M300 245L592.5 196.0\"/>\n      <path d=\"M300 119C226 119 168 157 135 214 112 255 106 289 114 319 124 349 186 355 246 363 280 366 320 366 354 363 414 355 476 349 486 319 494 289 488 255 465 214 432 157 374 119 300 119Z\"/></g>\n    <path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/></g></svg>",
    "body": "<svg class=\"cr-art cr-hero\" viewBox=\"40 0 520 656\" role=\"img\" aria-label=\"The finished doll with its body\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern></defs><rect x=\"252\" y=\"516\" width=\"46\" height=\"84\" rx=\"16\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M245 618C240 592 256 580 273 580 288 580 300 592 298 618Z\" fill=\"var(--y-teal)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M240 618H298.500C299 634 290 638 270 638 248 638 236 634 240 618Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><rect x=\"252\" y=\"516\" width=\"46\" height=\"84\" rx=\"16\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M245 618C240 592 256 580 273 580 288 580 300 592 298 618Z\" fill=\"var(--y-teal)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M240 618H298.500C299 634 290 638 270 638 248 638 236 634 240 618Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g>\n    <path d=\"M256 384H344C350 424 338 446 334 466 338 486 352 504 350 528 330 538 270 538 250 528 248 504 262 486 266 466 262 446 250 424 256 384Z\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M256 384H344C350 424 338 446 334 466 338 486 352 504 350 528 330 538 270 538 250 528 248 504 262 486 266 466 262 446 250 424 256 384Z\" fill=\"url(#@@-w)\"/>\n    <path d=\"M255 384H345L341 404 300 438 259 404Z\" fill=\"var(--y-white)\"/>\n    <path d=\"M252 508L266 520 252 526Z\" fill=\"var(--y-white)\"/><path d=\"M348 508L334 520 348 526Z\" fill=\"var(--y-white)\"/>\n    <g><path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"33\" stroke-linecap=\"round\"/>\n      <circle cx=\"184\" cy=\"456\" r=\"19\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><circle cx=\"186\" cy=\"436\" r=\"9\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--y-white)\" stroke-width=\"27\" stroke-linecap=\"round\"/>\n      <path d=\"M222 435L203 446\" fill=\"none\" stroke=\"var(--y-magenta)\" stroke-width=\"28\"/>\n      <path d=\"M229 444L206 426M220 449L197 431M212 433L219 446\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"3\" stroke-linecap=\"round\"/></g><g transform=\"translate(600 0) scale(-1 1)\"><g><path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"33\" stroke-linecap=\"round\"/>\n      <circle cx=\"184\" cy=\"456\" r=\"19\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><circle cx=\"186\" cy=\"436\" r=\"9\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--y-white)\" stroke-width=\"27\" stroke-linecap=\"round\"/>\n      <path d=\"M222 435L203 446\" fill=\"none\" stroke=\"var(--y-magenta)\" stroke-width=\"28\"/>\n      <path d=\"M229 444L206 426M220 449L197 431M212 433L219 446\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"3\" stroke-linecap=\"round\"/></g></g><clipPath id=\"@@-o\"><path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\"/></clipPath>\n    <path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\" fill=\"var(--y-magenta)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g clip-path=\"url(#@@-o)\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"4\"><path d=\"M300 245L600.0 245.0M300 245L592.5 294.0M300 245L570.3 340.5M300 245L534.5 382.2M300 245L487.0 417.0M300 245L430.2 443.2M300 245L366.8 459.5M300 245L300.0 465.0M300 245L233.2 459.5M300 245L169.8 443.2M300 245L113.0 417.0M300 245L65.5 382.2M300 245L29.7 340.5M300 245L7.5 294.0M300 245L0.0 245.0M300 245L7.5 196.0M300 245L29.7 149.5M300 245L65.5 107.8M300 245L113.0 73.0M300 245L169.8 46.8M300 245L233.2 30.5M300 245L300.0 25.0M300 245L366.8 30.5M300 245L430.2 46.8M300 245L487.0 73.0M300 245L534.5 107.8M300 245L570.3 149.5M300 245L592.5 196.0\"/>\n      <path d=\"M300 119C226 119 168 157 135 214 112 255 106 289 114 319 124 349 186 355 246 363 280 366 320 366 354 363 414 355 476 349 486 319 494 289 488 255 465 214 432 157 374 119 300 119Z\"/></g>\n    <path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/></g></svg>"
   },
   "plain": {
    "head": "<svg class=\"cr-art cr-hero\" viewBox=\"40 -22 520 440\" role=\"img\" aria-label=\"The finished head in its hood\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern></defs><circle cx=\"300\" cy=\"4\" r=\"13\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"5\"/><clipPath id=\"@@-o\"><path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\"/></clipPath>\n    <path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\" fill=\"var(--y-magenta)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g clip-path=\"url(#@@-o)\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"4\"><path d=\"M300 245L600.0 245.0M300 245L592.5 294.0M300 245L570.3 340.5M300 245L534.5 382.2M300 245L487.0 417.0M300 245L430.2 443.2M300 245L366.8 459.5M300 245L300.0 465.0M300 245L233.2 459.5M300 245L169.8 443.2M300 245L113.0 417.0M300 245L65.5 382.2M300 245L29.7 340.5M300 245L7.5 294.0M300 245L0.0 245.0M300 245L7.5 196.0M300 245L29.7 149.5M300 245L65.5 107.8M300 245L113.0 73.0M300 245L169.8 46.8M300 245L233.2 30.5M300 245L300.0 25.0M300 245L366.8 30.5M300 245L430.2 46.8M300 245L487.0 73.0M300 245L534.5 107.8M300 245L570.3 149.5M300 245L592.5 196.0\"/>\n      <path d=\"M300 119C226 119 168 157 135 214 112 255 106 289 114 319 124 349 186 355 246 363 280 366 320 366 354 363 414 355 476 349 486 319 494 289 488 255 465 214 432 157 374 119 300 119Z\"/></g>\n    <path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/></g></svg>",
    "body": "<svg class=\"cr-art cr-hero\" viewBox=\"40 0 520 656\" role=\"img\" aria-label=\"The finished doll with its body\"><defs><pattern id=\"@@-v\" width=\"16\" height=\"13\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 3l6.5 7 6.5-7\" fill=\"none\" stroke=\"#000\" stroke-opacity=\".1\" stroke-width=\"2.4\" stroke-linecap=\"round\"/></pattern>\n  <pattern id=\"@@-w\" width=\"13\" height=\"11\" patternUnits=\"userSpaceOnUse\"><path d=\"M1.5 2.5l5 5.5 5-5.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".16\" stroke-width=\"2\" stroke-linecap=\"round\"/></pattern></defs><rect x=\"252\" y=\"516\" width=\"46\" height=\"84\" rx=\"16\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M245 618C240 592 256 580 273 580 288 580 300 592 298 618Z\" fill=\"var(--y-teal)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M240 618H298.500C299 634 290 638 270 638 248 638 236 634 240 618Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><rect x=\"252\" y=\"516\" width=\"46\" height=\"84\" rx=\"16\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M245 618C240 592 256 580 273 580 288 580 300 592 298 618Z\" fill=\"var(--y-teal)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M240 618H298.500C299 634 290 638 270 638 248 638 236 634 240 618Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></g>\n    <path d=\"M256 384H344C350 424 338 446 334 466 338 486 352 504 350 528 330 538 270 538 250 528 248 504 262 486 266 466 262 446 250 424 256 384Z\" fill=\"var(--y-black)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M256 384H344C350 424 338 446 334 466 338 486 352 504 350 528 330 538 270 538 250 528 248 504 262 486 266 466 262 446 250 424 256 384Z\" fill=\"url(#@@-w)\"/>\n    <path d=\"M255 384H345L341 404 300 438 259 404Z\" fill=\"var(--y-white)\"/>\n    <path d=\"M252 508L266 520 252 526Z\" fill=\"var(--y-white)\"/><path d=\"M348 508L334 520 348 526Z\" fill=\"var(--y-white)\"/>\n    <g><path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"33\" stroke-linecap=\"round\"/>\n      <circle cx=\"184\" cy=\"456\" r=\"19\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><circle cx=\"186\" cy=\"436\" r=\"9\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--y-white)\" stroke-width=\"27\" stroke-linecap=\"round\"/>\n      <path d=\"M222 435L203 446\" fill=\"none\" stroke=\"var(--y-magenta)\" stroke-width=\"28\"/>\n      <path d=\"M229 444L206 426M220 449L197 431M212 433L219 446\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"3\" stroke-linecap=\"round\"/></g><g transform=\"translate(600 0) scale(-1 1)\"><g><path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--cr-line)\" stroke-width=\"33\" stroke-linecap=\"round\"/>\n      <circle cx=\"184\" cy=\"456\" r=\"19\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><circle cx=\"186\" cy=\"436\" r=\"9\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n      <path d=\"M268 408L206 444\" fill=\"none\" stroke=\"var(--y-white)\" stroke-width=\"27\" stroke-linecap=\"round\"/>\n      <path d=\"M222 435L203 446\" fill=\"none\" stroke=\"var(--y-magenta)\" stroke-width=\"28\"/>\n      <path d=\"M229 444L206 426M220 449L197 431M212 433L219 446\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"3\" stroke-linecap=\"round\"/></g></g><clipPath id=\"@@-o\"><path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\"/></clipPath>\n    <path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 16C196 16 124 92 104 188 98 222 74 262 76 312 78 354 120 384 182 391 250 398 350 398 418 391 480 384 522 354 524 312 526 262 502 222 496 188 476 92 404 16 300 16Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M300 112C222 112 162 152 126 214 102 256 94 286 98 318 102 350 142 362 192 368 262 377 338 377 408 368 458 362 498 350 502 318 506 286 498 256 474 214 438 152 378 112 300 112Z\" fill=\"var(--y-magenta)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>\n    <g clip-path=\"url(#@@-o)\" fill=\"none\" stroke=\"var(--y-teal)\" stroke-width=\"4\"><path d=\"M300 245L600.0 245.0M300 245L592.5 294.0M300 245L570.3 340.5M300 245L534.5 382.2M300 245L487.0 417.0M300 245L430.2 443.2M300 245L366.8 459.5M300 245L300.0 465.0M300 245L233.2 459.5M300 245L169.8 443.2M300 245L113.0 417.0M300 245L65.5 382.2M300 245L29.7 340.5M300 245L7.5 294.0M300 245L0.0 245.0M300 245L7.5 196.0M300 245L29.7 149.5M300 245L65.5 107.8M300 245L113.0 73.0M300 245L169.8 46.8M300 245L233.2 30.5M300 245L300.0 25.0M300 245L366.8 30.5M300 245L430.2 46.8M300 245L487.0 73.0M300 245L534.5 107.8M300 245L570.3 149.5M300 245L592.5 196.0\"/>\n      <path d=\"M300 119C226 119 168 157 135 214 112 255 106 289 114 319 124 349 186 355 246 363 280 366 320 366 354 363 414 355 476 349 486 319 494 289 488 255 465 214 432 157 374 119 300 119Z\"/></g>\n    <path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"var(--y-white)\" stroke=\"var(--cr-line)\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M300 126C230 126 174 162 144 214 122 254 118 292 130 320 146 348 230 358 300 358 370 358 454 348 470 320 482 292 478 254 456 214 426 162 370 126 300 126Z\" fill=\"url(#@@-v)\"/>\n    <path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/><g transform=\"translate(600 0) scale(-1 1)\"><path d=\"M272 252C258 284 206 310 164 300 134 292 122 262 132 232 140 204 164 176 190 172 218 186 254 218 272 252Z\" fill=\"var(--y-white)\" stroke=\"var(--y-magenta)\" stroke-width=\"19\" stroke-linejoin=\"round\"/></g></svg>"
   }
  }
 }
];
