---
name: controls
description: Makes a Godot game work with a controller, with keys the player chooses, and for people who are colour-blind, and checks it. Use it when a game gets its first controls, a menu or a screen with settings, and before a version goes to players.
---

# Controls and colours for everybody

These cost little on the first day, and much when a game is almost done.

## Controller and own keys
- Every deed of the player is an action in the Input Map, such as `jump`, with a key and a button or stick on a controller. The code asks only for actions: `Input.is_action_pressed("jump")`, `Input.get_vector("left", "right", "up", "down")`. Never for a key.
- Use `physical_keycode`, so WASD stands in the same place on every keyboard.
- A screen where players choose their own keys: wait for the next `InputEvent`, put it in with `InputMap.action_erase_event` and `action_add_event`, and save it with the settings. Say so when a key is already in use, and give a way back to how it was. [Maaack's Input Remapping](https://github.com/Maaack/Godot-Input-Remapping) (MIT) is such a screen, ready-made.
- Every screen calls `grab_focus()` on its first button when it opens, and shows clearly which one is selected.
- Texts never name a key. Show the button of what the player holds: `event is InputEventJoypadButton` says when that changes. The free add-on [Controller Icons](https://github.com/rsubtil/controller_icons) (MIT) has the pictures.
- Shaking the controller, quick pressing and holding a button long can be switched off.

`node <folder>/controls.mjs <game> --at menu,shop` starts the game and says which action has no controller or key, which keys are fixed in the code, whether there is code to choose others, and where a controller gets stuck on a screen. Buttons only for fingers go in the group `touch`. A part that can't stand alone is left out with `--leave card.tscn`. 

Then have the AI players play with a controller: `node <play.mjs of godot:godot> runs <game> --by careful,bold --pad`. Everything they do then goes over the button or stick the game has for it, and nothing over keys or the mouse. It names what they needed and no part of a controller does. Play the same without `--pad` too: a game that ends otherwise is harder with a controller, often because it doesn't look how far a stick is.

By hand, also through the menus: `look <game> pad-down:0.1 pad-a:0.1 pad-stick-right=0.5+pad-rt:2`. The names are those of an Xbox controller: `pad-` with `a b x y`, `lb rb`, `l3 r3`, `up down left right` for the cross, `start back`; and with how far, from 0 to 1, `stick-left` and its kind, `look-left` and its kind for the right stick, `lt rt`. A player in `play.gd` can hold them as well, so one that steers half gives `["pad-stick-right=0.5"]` in `by`.

No real controller is used here, and a game that asks which ones are connected finds none. So ask the person to play a minute with theirs, and say when nobody has.

## Colours
- Never let colour alone say something. An enemy, a key or a warning also has its own shape, sign or brightness.
- A setting is the second step, not the first: another set of colours for what matters (blue and orange instead of red and green), not a filter over the whole game.

1. Take pictures of the busiest moments with `play.mjs look` (skill `godot:godot`).
2. `node <folder>/colours.mjs see 02.png seen.png` shows that picture as people see it who miss red, green or blue. Look at it: what can't you find any more? Show it to the person.
3. `node <folder>/colours.mjs apart 02.png enemy=0.2,0.3 friend=0.5,0.6` measures spots in it against each other. It takes a picture from any program. The limit is a rule of thumb, and these pictures are a model of what somebody sees, not proof.
