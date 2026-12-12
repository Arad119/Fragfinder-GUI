// Comparing real names with Liquipedia's.
//
// The list keeps names short ("Olof Kajbjer") while Liquipedia has the full name ("Olof Markus
// Kajbjer Gustafsson"), and names from Cyrillic and other scripts are romanized in different ways
// ("Vorobiev" / "Vorobyev", "Mikhailov" / "Mikhaylov"). A name in the list fits Liquipedia's when
// every word of it matches a word of Liquipedia's name, in any order (Mongolian names are written
// family name first), ignoring case, accents and those spelling differences. A short form of a
// first name counts too: "Josh" for "Joshua", "Nick" for "Nicholas".

// Cyrillic letters that look Latin, which turn up in Liquipedia's romanized names ("İsmailсan").
const LOOKALIKES = { а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i" };

const plain = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[авекмнорстухі]/g, (ch) => LOOKALIKES[ch])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/gi, "o")
    .replace(/æ/gi, "ae")
    .replace(/ß/g, "ss")
    .toLowerCase();

const words = (name) => plain(name).split(/[^a-z0-9]+/).filter(Boolean);

/** Spelling that romanizations disagree on: y and j as i, doubled letters as one. */
const skeleton = (w) => w.replace(/[yj]/g, "i").replace(/(.)\1+/g, "$1");

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

function sameWord(a, b) {
  if (a === b) return true;
  const sa = skeleton(a);
  const sb = skeleton(b);
  // One letter apart is a spelling variant ("Marev" / "Maryev") for words long enough that it
  // can't turn one name into another.
  if (sa === sb || (Math.min(sa.length, sb.length) >= 5 && editDistance(sa, sb) <= 1)) return true;
  // A short form: "Josh" for "Joshua", "Abdul" for "Abdulkhalik", and from four letters with a
  // different last letter, "Nick" for "Nicholas".
  return (a.length >= 3 && b.startsWith(a)) || (a.length >= 4 && b.length > a.length && b.startsWith(a.slice(0, -1)));
}

/** True when the list's real name is Liquipedia's, shortened or spelled another way. */
export function fitsRealName(ours, theirs) {
  const mine = words(ours);
  const pool = words(theirs);
  if (!mine.length || !pool.length) return mine.length === pool.length;
  for (const w of mine) {
    const i = pool.findIndex((p) => sameWord(w, p));
    if (i < 0) return false;
    pool.splice(i, 1); // each of Liquipedia's words matches once
  }
  return true;
}
