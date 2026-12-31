# This tool is a shared list

What an eina de butxaca is, its files and rules and the tool API are in the
guide: the one the app's tool editor gave you, or outside the app
https://einesdebutxaca.cat/agents.md. This file says how this one is built.
The page's files (`index.html`, `app.js`, `style.css`, `lib/`) are in `ui/`,
and the rules in `rules/topics/`.

## This tool

Rewrite this section for the tool you make, and keep it true: it is what the
next agent reads to change the tool without breaking its data.

A shared list where each item has comments. Three public topic types:

`topic('items')`, one for the whole tool:

- `add-item` `{ text }`: anyone adds an item.
- `edit-item` `{ item, text, after? }`: anyone renames an item. `item` is the hash
  of the `add-item`, and `after` the `edit-item` it was changed from.
- `remove-item` `{ item }`: only the item's author may.
- `check-item` `{ item, done, after? }`: anyone ticks an item or unticks it.
  `after` is the `check-item` it was changed from.

`topic('profiles')`, one for the whole tool:

- `set-profile` `{ name }`, with at most one picture in `blobs`: a copy of who
  someone is in the app, or a name they wrote. The latest one counts.

`topic('comments', itemHash)`, one per item, found as the item shows:

- `add-comment` `{ text }`.

Other tools reach the items as tasks, each by the hash of its `add-item` as `id`:
`functions/tasks` lists them, done or not, `functions/task` gives one, `functions/add-tasks`
adds some, such as what is missing for a recipe, and `functions/change-task` and
`functions/remove-task` change or remove one with the same operations as the page, so the
rules judge them alike: only its author removes an item. The list keeps no notes or days, so
`change-task` leaves those out.

**In a clone.** A clone starts empty. When whoever cloned it opens it, `ui/bring-in.js` asks the tool
it was cloned from for what is in the list, done or not, with
`functions/export-task-list`, whose definition is also in `external-functions/`, for the clone to call it on the
original. The app asks the person first. Who added each thing and the comments stay: they are of the people who are there.
In a tool of your own, give it a name and a description of its own, the same in both places: with
these, it would ask every other tool that started from this example. Once people have it, never change
them, or the clones there are no longer find it. When there is something new to keep, export it
too, if it is as useful with other people or alone.

## How it is built

Framework7's core, with nothing on top, loaded as the global `Framework7` from
`lib/`. Never edit the files in `lib/`; add your own beside them.

- **No text in the code**: what the page, the notifications and the functions say
  is in `translations/`, one file for each language, and is said with
  `translate('key', { … })`. Dates, numbers and lists are worded in `language`,
  which comes from the same `./__api.js`. A new text goes in every language there is.
- **A component for each screen**: a function given `props` and a context, that
  returns the function that draws it with `$h`. What is in `${…}` is always text,
  never markup. Docs: https://framework7.io/docs/router-component
- **`topicStores` for the data** (`lib/logs.js`). Say once what a type of topic
  works out from its operations: `const itemsOf = topicStores('items', { items: itemsFrom })`.
  A component opens it, `const { items, topicId } = await itemsOf(context)`, which waits for
  what the device has, then reads `items.value` as it draws and redraws whenever it
  changes. It closes by itself.
- **Routes to move between screens**. Opening something is a link,
  `<a href=${`/item/${item.hash}/`}>`, and what is after `:` in the route's path reaches the
  component as a prop (`props.item`). A popup is a route too.
- **`lib/screens.js` for what every screen needs**: `startApp` with the routes, `write` for
  an operation, which says it when it fails, `toast`, `confirmDestructive`, `confirmDiscard`,
  `emptyScreen`, and the classes of the bars. `lib/look.css` is what every tool's look has in common.

What to keep to:

- **The order is `inOrder`'s, never `timestamp`'s.** A phone's clock can be wrong,
  and its owner can set it. `topicStores` gives operations after those before
  them in their author's log and after those their payload names by hash. So
  one pass is enough to work things out, and an operation that must come after
  another names it.
- **Open topics at the top of a component, never inside the function it
  returns**, which runs on every redraw. Draw only from `.value`s and props; what
  is only of the screen is a `$ref`.
- **Handlers only write.** The screen changes when the operation comes back
  through the topic, never by hand.
- **Writing takes time and can fail.** A second tap meanwhile does nothing, what
  was typed stays if it fails, and the person may have gone elsewhere by the
  time it ends (`leaveIfStillHere`).
- **What a link names may be gone.** Say so, never show an empty form for it.
- **Escape what people typed before it goes in a dialog or a toast**
  (`escaped`): those take markup, and would run it.
- **Name a component's props in one lowercase word**: Framework7 lowercases
  those given as `<${Row} item=…>`. The ones from a route stay as written.
- **Give every row of a list a `key`**, the hash of what it shows. An input's
  `value` is worked out once, before the function that draws, so that a redraw
  never writes over what is being typed.
- **Rules check what they refer to** with `ctx.get`, which gives an operation of
  the same topic, never `null`, and compare authors when only the author may.
  Anyone can write what the rules accept.
- **`scenarios.json`** says what each rule must accept and refuse, and the app
  plays it before installing the tool. Add steps for every operation type.
- `lib/sandbox.js` loads before Framework7, which would not start without it.
  `alert()`, `prompt()` and `confirm()` do nothing: ask with `$f7.dialog`.
- **The name of a page about one thing is that thing's** (`detail-title`): whole
  over the page, however long, and in the bar once it has scrolled away.
- **Enter sends** where people write to each other (`sendOnEnter`), and Shift with
  it makes a new line.
- **What can fail in normal use is caught where it is done, and said**: a write, a call to
  another tool, a picture not here yet. Only that: a mistake in the code must
  come out, for the app offers to fix what nothing caught. So never a
  `catch` that says nothing.
- Keep the loading screen (`#loading`), and start with `startApp`: it takes that away, and
  makes `#add-button` offer the app to whoever opens the tool's link without it. So show that button to them too.

Patterns this one shows, to reuse:

- **Undoing what someone else did**: `check-item` names the one it follows, so
  unticking works even if the tick came from a phone whose clock is ahead.
- **A topic per thing, found while the tool runs**: `CommentCount` follows its
  own item's comments. A list cannot sort by what is in those topics, and a
  rule sees only its own: `add-comment` cannot check that the item exists.
- **People** (`lib/profiles.js`): the names and pictures of whoever has said who
  they are. The app knows both, and gives them if the person lets it
  (`external-functions/identity.json`, whose words never change); nobody else can
  ask theirs, so each publishes a copy in `topic('profiles')`. `offerToIntroduceMyself`
  asks before the first thing others see, never only to look, and goes on without.
  `refreshMyProfile` copies again each time the tool opens. Show people with
  `avatarOf` and `nameOf`, which says "tu" for this person and tells apart
  two with the same name.
- **A name is changed where it is read** (`#item-name`): touching it is enough, and
  Enter or leaving it saves it. What is being typed is never written over, and
  stays if it could not be saved.
- **A function cannot import**: each `functions/*/index.js` but `add-tasks` has its own
  copy of `inOrder` and of what `itemsFrom` does. Change them together.

## The look: each platform's own

By default the tool follows each platform's own guidelines: Material's on Android
(https://m3.material.io) and Apple's on an iPhone
(https://developer.apple.com/design/human-interface-guidelines), light or dark as the
phone is. Leave them only where the person asks for something else, or where what
the tool is asks for a world of its own, such as a 3D game; and even then only
there: choosing who to play with, its dialogs and its lists stay native.
Framework7 does it as long as the screen is made of its components, with their
documented classes: https://framework7.io/docs/. Do not make your own buttons,
lists, bars or controls, nor restyle its. Before writing a style, look for its
class for it: `block-title-large`, `media-list`, `preloader`, and the ones for
space and place (`margin-top`, `padding-horizontal`, `display-flex`,
`justify-content-center`). `style.css` is only for what it has nothing for:
colours come from its variables, and the tool's accent from
`colors: { primary }` in `new Framework7`.

- **Bars.** The first page has `firstNavbarClass`, a large title on iOS; the
  others `navbarClass`. On iOS a word and an icon go on opposite sides of the
  bar, never in one group.
- **Adding** is a `fab` on Android and a `plus` in the bar on iOS
  (`$theme.md`, `$theme.ios`).
- **A form of one line** is a `sheet` over the keyboard on Android, and a popup on iOS.
- **A longer form is a popup** with `Cancel·la` and `Desa` in its bar on both, `Desa`
  a filled round button on Android and a word on iOS,
  disabled until there is something to save, and a question before throwing
  away what was typed (`confirmDiscard`). Its title says what is new (`Tasca nova`), not `Afegeix`. Its list is `list-strong-ios inset-ios`. What is wrong is
  said under the field (`item-input-error-message`), not in a toast.
- **What a swipe or a long press does can be done with a button too**: on iOS an
  `ellipsis` that opens `$f7.actions`, on Android a `more_vert` with a menu at the
  button (`$f7.actions` with `forceToPopover`), never a sheet from the bottom. Uncovering buttons with a swipe is only for iOS.
- **Buttons say what they do** (`Esborra`, never `D'acord`), in red and asking
  first when it cannot be undone.
- **A screen with nothing yet** says what to do, in the middle under an icon
  (`.empty`), never as a line of text at the top.
- **What is tapped is at least 48px**, and what people wrote can be read whole.
- **Beside anything that comes and goes, choose by `$theme`**, not with
  `if-not-md` and `md-only`: Framework7 takes those out of the page once it
  opens, and redrawing next to one that is gone breaks. What replaces something
  else in the same place has its own `id` or `key`.
- Icons are one per theme, by their name in the font: `f7-icons if-not-md`
  (https://framework7.io/icons/) and `material-icons md-only`
  (https://fonts.google.com/icons). Alone in a button, it needs an
  `aria-label`. Rows have `no-chevron` on Android.
- `style.css` is for what Framework7 has no component for. Keep what it has:
  each rule says what it is for.
