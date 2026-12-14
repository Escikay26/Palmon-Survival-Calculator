# Game artwork

Unofficial fan calculator. Game artwork belongs to its respective rights holders. Source repositories are listed for attribution; this is not a claim that the artwork is covered by a software license.

## Local PNG files

Source: https://github.com/Marcelo-Vian/palmon-survival-pedia/tree/main/assets/item_icons

| Local file | Source filename |
| --- | --- |
| equipment/headgear.png | icon_head5__241667521.png |
| equipment/shield.png | icon_armor5__1084024610.png |
| equipment/accessory.png | icon_jewelry5__721088251.png |
| equipment/weapon.png | icon_weapon5__615158043.png |
| resources/opus-pearl.png | item_icon_forge__557622795.png |
| resources/ur-token.png | item_icon_chip5__-1559560523.png |
| resources/temperit-small.png | item_icon_fragment1__-1450902157.png |
| resources/temperit-medium.png | item_icon_fragment2__-1450902158.png |
| resources/temperit-large.png | item_icon_fragment3__-1450902159.png |
| resources/titan-seal.png | item_icon_taitan__-1563284707.png |
| resources/bloomstone.png | item_icon_taitan2__-328371701.png |
| resources/vs-token.png | item_icon_AllianceVS__-860898950.png |
| resources/electricity.png | money_icon_12__-209438030.png |
| resources/gold.png | money_icon_6__1598165949.png |
| resources/lumber.png | money_icon_7__-1130717406.png |
| resources/steel.png | money_icon_8__435366535.png |

Source: https://github.com/longchiri/palmon-tool/tree/main/images

- resources/opus-pearl-framed.png: bead.png
- resources/ur-token-framed.png: promo.png

Source: https://github.com/Marcelo-Vian/palmon-survival-pedia/tree/main/assets/bosses/apk_forms

- bosses/flapnir.png: formation_pic_bossc1.png
- bosses/oinkohm.png: formation_pic_bossc2.png
- bosses/inkuisitor.png: formation_pic_bossc3.png
- bosses/bogolem.png: formation_pic_bossc4.png
- bosses/ophidillain.png: formation_pic_bossc5.png (reserved for future use)

The boss source colors differ from in-game colors. CSS displays grayscale watermarks without modifying the original files.

## Research artwork

Source: https://github.com/Palmon-tools/palmon-calculator-tools/tree/07a90c0a0099a4ae05fd726c93f4846446f8b0b0/tech_icons

The manually triggered Pages deployment checks out the pinned source revision and runs scripts/prepare-research-assets.py to copy and verify the referenced PNGs into assets/research. These generated files are included in the deployed artifact, not committed to this repository. For local development, run the script with the path to the source tech_icons directory.

All currently imported core PNGs were verified against the source Git blob hashes.

Research category icons are mapped to the original category sprite paths in the pinned source's techtrees_final.json. Squad 1–4 intentionally share the same source icon.
