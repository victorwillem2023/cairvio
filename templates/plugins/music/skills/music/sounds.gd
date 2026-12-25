extends Node
## Plays the sounds in res://sounds by their name. Make this an autoload called Sounds.

const PLACE := "res://sounds/"
const KINDS := [".wav", ".ogg", ".mp3"]
const FADE := 1.0
const SILENT := -60.0

var _below: AudioStreamPlayer
var _rise: Tween
var _name := ""


func _ready() -> void:
	# a button in a menu sounds too while the game is paused
	process_mode = Node.PROCESS_MODE_ALWAYS


## Plays a sound once, from its start, also one that repeats by itself. Gives its player, or null when there is no such sound.
func play(sound: String) -> AudioStreamPlayer:
	var stream := _find(sound)
	if stream == null:
		return null
	var player := _player(_once(stream))
	player.finished.connect(player.queue_free)
	player.play()
	return player


## What goes on below everything else. "same" changes nothing, "none" makes it silent.
func under(sound: String) -> void:
	if sound == "same" or sound == _name:
		return
	_name = sound
	if _below != null:
		var old := _below
		_below = null
		_rise.kill()
		var away := create_tween()
		away.tween_property(old, "volume_db", SILENT, FADE)
		away.tween_callback(old.queue_free)
	var stream := _find(sound)
	if stream == null:
		return
	_below = _player(stream)
	# a file that doesn't say that it repeats, starts again at its end
	_below.finished.connect(_below.play)
	_below.volume_db = SILENT
	_below.play()
	_rise = create_tween()
	_rise.tween_property(_below, "volume_db", 0.0, FADE).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_EXPO)


## Does what the tags of a scene in Ink say: "sound: rock_hit" and "under: sea".
func scene(tags: Array) -> void:
	for tag in tags:
		var said := str(tag).split(":", true, 1)
		if said.size() < 2:
			continue
		match said[0].strip_edges():
			"sound":
				play(said[1].strip_edges())
			"under":
				under(said[1].strip_edges())


func _once(stream: AudioStream) -> AudioStream:
	if stream is AudioStreamWAV and stream.loop_mode != AudioStreamWAV.LOOP_DISABLED:
		stream = stream.duplicate()
		stream.loop_mode = AudioStreamWAV.LOOP_DISABLED
	elif (stream is AudioStreamOggVorbis or stream is AudioStreamMP3) and stream.loop:
		stream = stream.duplicate()
		stream.loop = false
	return stream


func _player(stream: AudioStream) -> AudioStreamPlayer:
	var player := AudioStreamPlayer.new()
	player.stream = stream
	add_child(player)
	return player


func _find(sound: String) -> AudioStream:
	if sound == "" or sound == "none":
		return null
	for kind in KINDS:
		if ResourceLoader.exists(PLACE + sound + kind):
			return load(PLACE + sound + kind)
	push_warning("There is no sound called %s in %s" % [sound, PLACE])
	return null
