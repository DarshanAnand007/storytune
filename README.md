# Storytune

You have the photo. You are stuck on the caption and the song.

Storytune is an open source plugin for Claude. Share a photo and it gives you
three captions, three songs, and one pair it would post.

> **Status:** early release (v0.1.0). Feedback and pull requests are welcome.

## Install

In Claude Code:

```
/plugin marketplace add DarshanAnand007/storytune
/plugin install storytune@storytune
```

## Use

Attach a photo, or describe one, and ask normally:

```
What should I caption this, and which song for my story?
```

```
Post caption for this one, in Hinglish. Something funny.
```

### Example

A sample of the format, for "chai on a rainy balcony, one empty chair":

> **Captions**
> 1. Quiet: Rain, chai, no plans.
> 2. Playful: Saved a seat for the rain. It came in anyway.
> 3. Warm: Some evenings only ask you to sit down.
>
> **Songs**
> 1. Safe: Come Away With Me, Norah Jones. Slow and warm. Use the opening.
> 2. Fresh: White Gloves, Khruangbin. Hazy and unhurried. Use the guitar intro.
> 3. Regional: Iktara, from Wake Up Sid. Made for Mumbai rain. Use the chorus.
>
> **Post this:** "Rain, chai, no plans." with White Gloves. Both leave space for the photo.

## What makes it different

- **Starts from your photo.** Every caption has to use a detail from it.
- **Few choices.** Three moods and one recommendation, not a list of thirty.
- **Your language.** It replies in the language or mix you write in.
- **Careful with songs.** It is told to leave out songs it cannot confirm.

## Limits

- It cannot post to Instagram or open its music library.
- Song availability depends on your country and account type.
- It can still get a song wrong, so search for the title before you post.

## How it works

There is no app or server. The plugin is a set of instructions Claude follows:

```
.claude-plugin/plugin.json                     name and version
.claude-plugin/marketplace.json                lets people install from this repo
skills/storytune/SKILL.md                      the main instructions
skills/storytune/references/song-matching.md   which songs suit which photos
```

## Contribute

Good first contributions:

- Song matching notes for a language or music scene you know well
- Example photos (your own) where the caption came out wrong, and why
- Caption styles for formats that are not covered yet

Open an issue or send a pull request.

## License

MIT. Not affiliated with Instagram, Meta or Anthropic.
