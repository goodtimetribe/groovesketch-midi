# GrooveSketch SDK quickstart

This quickstart shows how to consume the reusable GrooveSketch generation
engine from an independent .NET console application. It does not require
GrooveSketch.Web, GrooveSketch.Api, ASP.NET, dependency injection, a browser,
or MIDI hardware.

## Prerequisites

- .NET 10 SDK
- A checkout of this repository

The current repository exposes the generation engine as the
`src/GrooveSketch.Core/GrooveSketch.Core.csproj` project. There is no published
NuGet package in this repository; use a project reference for a repository
consumer.

## Create a generator

Reference Core from a console application's project file:

```xml
<ItemGroup>
  <ProjectReference Include="../../src/GrooveSketch.Core/GrooveSketch.Core.csproj" />
</ItemGroup>
```

The simplest supported construction uses the concrete parameterless generator:

```csharp
using BasslineGenerator.Models;
using Generator = BasslineGenerator.Generation.BasslineGenerator;

var generator = new Generator();
```

The `Generator` alias avoids the current class/namespace name overlap. No
dependency-injection container or application configuration is needed.

## Configure and generate a sketch

Create `GeneratorSettings` and call `Generate`. These are the settings used by
the executable sample:

```csharp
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
```

The fixed `Seed` makes this example repeatable with the current implementation.
It is useful for demonstrations and comparisons; callers should not infer a
broader compatibility guarantee across future engine versions.

## Inspect the result

`Generate` returns a `GenerationResult`. The result includes the resolved
configuration, selected progression, generated `BassNote` values, statistics,
sections, motif information, and a DryWetMidi `MidiFile`.

The repository's complete minimal sample prints the seed, progression,
statistics, and a few generated notes:

```csharp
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
```

`BassNote.Start` and `BassNote.Length` are expressed in MIDI ticks. The
`GenerationResult.MidiFile` property is available when a consumer needs the
generated MIDI object; writing a file is intentionally outside this quickstart.
The existing CLI demonstrates local MIDI file output.

## Run the working sample

The repository includes the executable counterpart to this quickstart:

```sh
dotnet run --project samples/GrooveSketch.Sample
```

The sample references only `GrooveSketch.Core`, uses deterministic settings, and
prints generated musical data. Its source is the authoritative example for the
current API:

[`samples/GrooveSketch.Sample/Program.cs`](../samples/GrooveSketch.Sample/Program.cs)

For more advanced generation options, inspect `GeneratorSettings`,
`GenerationResult`, and the Core tests. For interactive prompts and MIDI file
output, see [`src/GrooveSketch.Cli`](../src/GrooveSketch.Cli).
