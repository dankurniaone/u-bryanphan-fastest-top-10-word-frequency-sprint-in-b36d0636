import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// Top 10 word frequency. Input is lowercase a-z words split by whitespace
// (space, tab, LF, CR). Order: count descending, then word ascending.
//
// Counting splits by word length because each range has a cheaper exact key:
//   1-3 letters: direct index into a counter array (26 + 676 + 17576 slots)
//   4-6 letters: packed into one integer (5 bits a letter, sentinel bit),
//                kept in an open-addressing table, compared by that integer
//   7-12 letters: same table, keyed by a 32-bit hash, words compared byte
//                by byte on a hash hit so hash collisions never merge words
//   over 12: a Map on the word string, so long shared prefixes are hashed
//                and compared by native code instead of a JS byte loop
// A text of mostly long words goes through a native match and Map instead,
// picked by sampling the first bytes. The table starts small and grows when
// it passes three quarters full, by four times when most words seen so far
// are new, which is the case that needs the room.

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inputDir);
let name = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { name = names[i]; break; }
}
const buf = readFileSync(inputDir + '/' + name);
const n = buf.length;
const b = new Uint8Array(buf.buffer, buf.byteOffset, n);

let sampleLetters = 0;
let sampleWords = 0;
let inWord = false;
const sampleEnd = n < 4096 ? n : 4096;
for (let j = 0; j < sampleEnd; j++) {
  const c = b[j];
  if (c >= 97 && c <= 122) {
    sampleLetters++;
    if (!inWord) { sampleWords++; inWord = true; }
  } else inWord = false;
}
const longText = sampleWords > 0 && sampleLetters > sampleWords * 14;

const shortCounts = new Int32Array(18278);
const longCounts = new Map();

let cap = 8192;
while (cap < 32768 && cap * 24 < n) cap <<= 1;
let mask = cap - 1;
let shift = 32 - (31 - Math.clz32(cap));
// One slot is three ints: key, offset with length in the top 4 bits, and
// count. A count of 0 marks an empty slot.
let tab = new Int32Array(longText ? 0 : cap * 3);
let used = 0;
let words = 0;

function grow() {
  const old = tab;
  cap <<= used * 4 > words * 3 ? 2 : 1;
  mask = cap - 1;
  shift = 32 - (31 - Math.clz32(cap));
  tab = new Int32Array(cap * 3);
  for (let i = 0; i < old.length; i += 3) {
    const c = old[i + 2];
    if (c === 0) continue;
    const k = old[i];
    let idx = (Math.imul(k, 2654435761) >>> shift) * 3;
    while (tab[idx + 2] !== 0) idx = ((idx / 3 + 1) & mask) * 3;
    tab[idx] = k;
    tab[idx + 1] = old[i + 1];
    tab[idx + 2] = c;
  }
}

if (longText) {
  const text = buf.toString('latin1');
  for (const w of text.match(/[a-z]+/g) || []) {
    const prev = longCounts.get(w);
    longCounts.set(w, prev === undefined ? 1 : prev + 1);
  }
} else {
  let i = 0;
  while (i < n) {
    let c = b[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    let pack = 1;
    let h = 0;
    let len = 0;
    while (i < n) {
      c = b[i];
      if (c < 97 || c > 122) break;
      i++;
      len++;
      if (len <= 6) pack = (pack << 5) | (c - 96);
      else if (len === 7) {
        h = Math.imul(pack ^ 0x9e3779b9, 16777619);
        h = Math.imul(h ^ c, 16777619);
      } else if (len <= 12) h = Math.imul(h ^ c, 16777619);
    }
    words++;

    if (len <= 3) {
      let idx = b[start] - 97;
      if (len >= 2) idx = 26 + idx * 26 + (b[start + 1] - 97);
      if (len === 3) idx = 702 + (idx - 26) * 26 + (b[start + 2] - 97);
      shortCounts[idx]++;
      continue;
    }
    if (len > 12) {
      const w = buf.toString('latin1', start, i);
      const prev = longCounts.get(w);
      longCounts.set(w, prev === undefined ? 1 : prev + 1);
      continue;
    }

    const key = len <= 6 ? pack : h ^ (h >>> 13);
    let slot = Math.imul(key, 2654435761) >>> shift;
    for (;;) {
      const idx = slot * 3;
      const cnt = tab[idx + 2];
      if (cnt === 0) {
        tab[idx] = key;
        tab[idx + 1] = start | (len << 28);
        tab[idx + 2] = 1;
        used++;
        if (used * 4 > cap * 3) grow();
        break;
      }
      if (tab[idx] === key && (tab[idx + 1] >>> 28) === len) {
        if (len <= 6) { tab[idx + 2] = cnt + 1; break; }
        const o = tab[idx + 1] & 268435455;
        let same = true;
        for (let j = 0; j < len; j++) {
          if (b[o + j] !== b[start + j]) { same = false; break; }
        }
        if (same) { tab[idx + 2] = cnt + 1; break; }
      }
      slot = (slot + 1) & mask;
    }
  }
}

// Keep the best ten, sorted by count descending then word ascending. An
// entry is a count, the first six letters packed left-aligned as a cheap
// order key, and either a string or an offset and length into the input.
// The order key settles most ties; equal keys fall back to a full compare.
const topC = new Int32Array(10);
const topO = new Int32Array(10);
const topL = new Int32Array(10);
const topK = new Int32Array(10);
const topS = new Array(10).fill(null);
let topN = 0;

function lexCmp(s1, o1, l1, s2, o2, l2) {
  const m = l1 < l2 ? l1 : l2;
  for (let j = 0; j < m; j++) {
    const a = s1 === null ? b[o1 + j] : s1.charCodeAt(j);
    const c = s2 === null ? b[o2 + j] : s2.charCodeAt(j);
    if (a !== c) return a - c;
  }
  return l1 - l2;
}

function consider(count, s, o, l, k) {
  if (topN === 10) {
    const lastC = topC[9];
    if (count < lastC) return;
    if (count === lastC) {
      if (k > topK[9]) return;
      if (k === topK[9] && lexCmp(s, o, l, topS[9], topO[9], topL[9]) >= 0) return;
    }
  }
  let pos = topN < 10 ? topN : 9;
  while (pos > 0) {
    const pc = topC[pos - 1];
    if (pc > count) break;
    if (pc === count) {
      if (topK[pos - 1] < k) break;
      if (topK[pos - 1] === k && lexCmp(topS[pos - 1], topO[pos - 1], topL[pos - 1], s, o, l) < 0) break;
    }
    pos--;
  }
  const end = topN < 10 ? topN : 9;
  for (let j = end; j > pos; j--) {
    topC[j] = topC[j - 1];
    topO[j] = topO[j - 1];
    topL[j] = topL[j - 1];
    topK[j] = topK[j - 1];
    topS[j] = topS[j - 1];
  }
  topC[pos] = count;
  topO[pos] = o;
  topL[pos] = l;
  topK[pos] = k;
  topS[pos] = s;
  if (topN < 10) topN++;
}

function lexKeyStr(w) {
  let k = 0;
  for (let j = 0; j < 6; j++) k = (k << 5) | (j < w.length ? w.charCodeAt(j) - 96 : 0);
  return k;
}

for (let idx = 0; !longText && idx < 18278; idx++) {
  const c = shortCounts[idx];
  if (c === 0) continue;
  if (topN === 10 && c < topC[9]) continue;
  let w;
  if (idx < 26) w = String.fromCharCode(97 + idx);
  else if (idx < 702) {
    const v = idx - 26;
    w = String.fromCharCode(97 + ((v / 26) | 0), 97 + (v % 26));
  } else {
    const v = idx - 702;
    w = String.fromCharCode(97 + ((v / 676) | 0), 97 + (((v / 26) | 0) % 26), 97 + (v % 26));
  }
  consider(c, w, 0, w.length, lexKeyStr(w));
}

for (let idx = 0; idx < tab.length; idx += 3) {
  const c = tab[idx + 2];
  if (c === 0) continue;
  if (topN === 10 && c < topC[9]) continue;
  const offLen = tab[idx + 1];
  const o = offLen & 268435455;
  const l = offLen >>> 28;
  let k = 0;
  for (let j = 0; j < 6; j++) k = (k << 5) | (j < l ? b[o + j] - 96 : 0);
  if (topN === 10 && c === topC[9] && k > topK[9]) continue;
  consider(c, null, o, l, k);
}

for (const [w, c] of longCounts) {
  if (topN === 10 && c < topC[9]) continue;
  consider(c, w, 0, w.length, lexKeyStr(w));
}

let out = '';
for (let j = 0; j < topN; j++) {
  const w = topS[j] === null ? buf.toString('latin1', topO[j], topO[j] + topL[j]) : topS[j];
  out += w + ' ' + topC[j] + '\n';
}
const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outputDir + '/' + outName, out);
