using BasslineGenerator.Models;
using Generator = BasslineGenerator.Generation.BasslineGenerator;

var generator = new Generator();
var result = generator.Generate(new GeneratorSettings
{
    RootNote = "A",
    ScaleType = "Minor",
    Style = SongWorld.Acid,
    BPM = 120,
    Bars = 4,
    Progression = "acid-driver",
    Seed = 12345
});

var statistics = result.Statistics;

Console.WriteLine($"Seed: {result.Configuration.Seed}");
Console.WriteLine($"Progression: {result.Progression}");
Console.WriteLine($"Statistics: {statistics.NoteCount} notes, {statistics.UniqueNotes} unique pitches, " +
                  $"{statistics.LowestNote}–{statistics.HighestNote}, " +
                  $"{statistics.AverageNoteLengthBeats:0.####} beats average length");
Console.WriteLine("Sample notes:");

foreach (var note in result.Notes.Take(5))
{
    Console.WriteLine($"  MIDI {note.Pitch} at tick {note.Start} for {note.Length} ticks, velocity {note.Velocity}");
}
