# Data sources

`src/tone-model.generated.ts` and `test/fixtures/human-takes.json` contain numbers (pitch and level
per frame, and statistics of them) derived from recordings of native speakers:

- [Audio-CMN](https://github.com/hugolpz/audio-cmn/) (CC BY-SA 4.0, 2015), Chen Wang, Yue Tan,
  Nicolas Vion, Hugo Pierre Lopez.

Changes made: pitch tracking, selection, statistics. These two files are available under the same
licence, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Readings of the words come from [CC-CEDICT](https://cc-cedict.org/) (CC BY-SA 4.0).
