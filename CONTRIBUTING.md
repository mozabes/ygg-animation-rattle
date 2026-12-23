# Contributing

Thanks for your interest in `ygg-animation-rattle`!

This is a personal project that I build for myself, on my own timeline. Issues and pull requests are welcome, but I may take a while to answer, or say no.

## Issues

The most useful report is the `.yggab` file, the frame number, and your browser and GPU. Say whether [ygg-animation](https://github.com/mozabes/ygg-animation)'s own player draws it correctly: that one is the reference.

## Pull requests

1. **Open an issue first** for anything large.
2. **One thing per pull request.**
3. **Match the TypeScript player.** If the two disagree on a frame, this one is wrong until shown otherwise.
4. **Don't edit `app/src/format.rt` by hand.** `npm run generate` makes it from ygg-animation's schema.
5. **Keep the proof.** After a change in `bytes/`, run `npm run prove` and `npm run break`.

## Checks

There is no CI, because it can't build Rattle. Run them yourself:

```bash
npm test
npm run prove
```

The [README](README.md#working-on-it) lists the repos and tools that they need.
