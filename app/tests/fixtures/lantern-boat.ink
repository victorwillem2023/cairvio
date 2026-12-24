-> the_lamp_goes_out

=== the_lamp_goes_out ===
# scene: The lamp goes out
# place: The jetty
# hear: Wind around the lamp room
# sound: none
# under: same
The lighthouse goes dark an hour before the storm. Oda calls you to the jetty.
oda: The lamp burns on lanterns, and tonight I have none.
nel: How many do you need?
oda: Five. There are always a few adrift.
-> a_name_in_the_glass

=== a_name_in_the_glass ===
# scene: A name in the glass
# place: Open water
# hear: Small waves, and glass that taps the boat
# sound: none
# under: same
The first lantern floats by itself. Someone scratched a name in the glass: Ilse.
nel: One. Who is Ilse?
-> a_light_between_the_rocks

=== a_light_between_the_rocks ===
# scene: A light between the rocks
# place: The rocks
# hear: A man whistling, far off
# sound: none
# under: same
Four lanterns in the boat. The fifth one is waving at you: a man stands on the rocks, holding it.
bram: Evening! My boat and I disagree about where the water is. # as: A man on the rocks
nel: The storm is almost here.
+ [Help him] -> brams_boat
+ [Sail on] -> the_dark_channel

=== brams_boat ===
# scene: Bram’s boat
# place: The rocks
# hear: Wood that scrapes over rock
# sound: none
# under: same
You pull until his boat comes loose. He puts his lantern in your hands, and that makes five.
bram: Bram. I’d shake your hand, but I’m holding on with both.
nel: Five. Can you row?
-> two_boats

=== the_dark_channel ===
# scene: The dark channel
# place: Between two walls of rock
# hear: Your own oars, coming back as an echo
# sound: none
# under: same
You take the short way, between two walls of rock. His light gets smaller behind you.
nel: Four. Four is nearly five.
-> one_lantern_short

=== two_boats ===
# scene: Two boats
# place: Open water
# hear: The wind turns, and Bram shouts
# sound: none
# under: same
The wind turns. Bram rows ahead and shouts where the rocks are, and you keep the lanterns dry.
bram: Left! No, your other left!
nel: Count with me. It helps.
-> everyone_home

=== one_lantern_short ===
# scene: One lantern short
# place: Open water
# hear: The first rain on the water
# sound: none
# under: same
The first rain falls. You can see the dark lighthouse, and you have four lanterns.
nel: The man on the rocks still has the fifth.
+ [Turn back for him] -> brams_boat
+ [Go on with four] -> the_bell

=== everyone_home ===
# scene: Everyone home
# place: The lighthouse
# hear: A kettle, and the lamp that hums
# sound: none
# under: same
Oda hangs the five lanterns in the lamp, and the beam reaches far over the sea. Three cups of tea stand ready.
oda: Three cups. I had a feeling.
bram: Is there sugar?
oda: Ilse was my sister. She scratched her name in everything.
-> END

=== the_bell ===
# scene: The bell
# place: Open water
# hear: A bell in the rain
# sound: none
# under: same
The rain hides the lighthouse. Then a bell rings, and you steer by the sound.
nel: I hear you, Oda.
-> your_own_light

=== your_own_light ===
# scene: Your own light
# place: The lighthouse
# hear: none
# sound: none
# under: same
You hang your boat’s own lamp as the fifth. The beam reaches far over the sea, and your boat lies dark at the jetty until morning.
oda: You can’t sail home without it.
nel: Then I’ll stay for tea.
-> END
