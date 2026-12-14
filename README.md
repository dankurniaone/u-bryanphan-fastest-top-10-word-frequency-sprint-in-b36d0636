# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/dankurniaone/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/dankurniaone/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty above. `main.ts` reads the one file in `/input` (or `MAKEFUN_INPUT_DIR`) and writes the ten most frequent lowercase words to `/output` (or `MAKEFUN_OUTPUT_DIR`), one `word count` line each. Ties go to the word that comes first in byte order.

Counting splits by word length. Words of one to three letters index a counter array directly. Words of four to six letters pack into one integer in an open-addressing table. Words of seven to twelve letters use the same table with a hash key and a byte compare on hits, so colliding hashes never merge two words. Longer words go in a Map, and a text made of mostly long words takes a native match and Map path picked from a short sample of the first bytes.

Run it with Node 22:

```
MAKEFUN_INPUT_DIR=in MAKEFUN_OUTPUT_DIR=out node main.ts
```
