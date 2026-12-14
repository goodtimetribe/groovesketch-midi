using System.Text.Json;
using BasslineGenerator.Documents;

namespace BasslineGenerator.Tests;

public sealed class PortableDocumentTests
{
    [Fact]
    public void MinimalV1DocumentSerializesWithFormatAndVersion()
    {
        var document = MinimalDocument();

        var json = GrooveSketchDocumentSerializer.Serialize(document);
        using var parsed = JsonDocument.Parse(json);

        Assert.Equal("groovesketch.document", parsed.RootElement.GetProperty("format").GetString());
        Assert.Equal(1, parsed.RootElement.GetProperty("version").GetInt32());
    }

    [Fact]
    public void RepresentativeDocumentRoundTripsPreservingSemanticContent()
    {
        var document = RepresentativeDocument();

        var json = GrooveSketchDocumentSerializer.Serialize(document);
        var restored = GrooveSketchDocumentSerializer.Deserialize(json);

        AssertJsonEquivalent(document, restored);
        Assert.Equal(["main-drums", "aux-drums", "atmosphere"], restored.Tracks!.Select(track => track.Id));
        Assert.Equal(["drums", "drums", "atmosphere"], restored.Tracks!.Select(track => track.Role));
    }

    [Fact]
    public void DeserializeSerializeDeserializePreservesSemanticContent()
    {
        var first = GrooveSketchDocumentSerializer.Serialize(RepresentativeDocument());
        var second = GrooveSketchDocumentSerializer.Serialize(GrooveSketchDocumentSerializer.Deserialize(first));
        var restored = GrooveSketchDocumentSerializer.Deserialize(second);

        AssertJsonEquivalent(GrooveSketchDocumentSerializer.Deserialize(first), restored);
    }

    [Fact]
    public void NullRolesAndAbsentProvenanceAreValid()
    {
        var document = MinimalDocument() with
        {
            Tracks =
            [
                new PortableTrack { Id = "custom", Name = "Custom", Role = null, Notes = [] }
            ],
            Provenance = null
        };

        GrooveSketchDocumentValidator.Validate(document);
    }

    [Fact]
    public void ProvenanceMayDifferFromCurrentMusicalState()
    {
        var document = RepresentativeDocument() with
        {
            Musical = RepresentativeDocument().Musical! with { TempoBpm = 126 }
        };

        GrooveSketchDocumentValidator.Validate(document);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void EmptyTrackIdsAreRejected(string id) =>
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(WithTrack(track => track with { Id = id })));

    [Fact]
    public void DuplicateTrackIdsAreRejected() =>
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(WithTrack(track =>
            track with { Id = "aux-drums" })));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void EmptyTrackNamesAreRejected(string name) =>
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(WithTrack(track => track with { Name = name })));

    [Fact]
    public void ArbitraryRolesAndNonUuidIdsAreAccepted() =>
        GrooveSketchDocumentValidator.Validate(WithTrack(track => track with { Id = "track/with-readable-id", Role = "atmosphere" }));

    [Theory]
    [InlineData(-1)]
    [InlineData(128)]
    public void MidiNotesOutsideRangeAreRejected(int midiNote) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { MidiNote = midiNote })));

    [Theory]
    [InlineData(0)]
    [InlineData(128)]
    public void InvalidVelocitiesAreRejected(int velocity) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { Velocity = velocity })));

    [Fact]
    public void NegativeStartBeatsAreRejected() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { StartBeat = -0.01 })));

    [Theory]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void NonFiniteStartBeatsAreRejected(double startBeat) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { StartBeat = startBeat })));

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void NonPositiveDurationsAreRejected(double durationBeats) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { DurationBeats = durationBeats })));

    [Theory]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void NonFiniteDurationsAreRejected(double durationBeats) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GrooveSketchDocumentSerializer.Serialize(WithNote(note => note with { DurationBeats = durationBeats })));

    [Theory]
    [InlineData(0)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    public void InvalidTempoIsRejected(double tempoBpm) =>
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(
            MinimalDocument() with { Musical = MinimalDocument().Musical! with { TempoBpm = tempoBpm } }));

    [Fact]
    public void WrongFormatAndUnsupportedVersionAreRejected()
    {
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(
            MinimalDocument() with { Format = "other.document" }));
        Assert.Throws<ArgumentException>(() => GrooveSketchDocumentSerializer.Serialize(
            MinimalDocument() with { Version = 2 }));

        var wrongFormatJson = GrooveSketchDocumentSerializer.Serialize(MinimalDocument() with { Format = "groovesketch.document" })
            .Replace("\"format\": \"groovesketch.document\"", "\"format\": \"other.document\"");
        Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize(wrongFormatJson));
        var futureJson = GrooveSketchDocumentSerializer.Serialize(MinimalDocument())
            .Replace("\"version\": 1", "\"version\": 2");
        Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize(futureJson));
    }

    [Fact]
    public void MuchHigherFutureVersionIsRejectedWithoutV1Fallback()
    {
        var futureJson = GrooveSketchDocumentSerializer.Serialize(MinimalDocument())
            .Replace("\"version\": 1", "\"version\": 999");

        var exception = Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize(futureJson));

        Assert.Contains("version", exception.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void UnknownOptionalPropertiesRemainReadable()
    {
        var json = GrooveSketchDocumentSerializer.Serialize(MinimalDocument())
            .Replace("\"tracks\": []", "\"tracks\": [],\n  \"futureMetadata\": {\"example\": true}");

        var document = GrooveSketchDocumentSerializer.Deserialize(json);

        Assert.Empty(document.Tracks!);
        Assert.Equal(1, document.Version);
    }

    [Fact]
    public void MalformedJsonIsRejected()
    {
        Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize("{"));
        Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize(""));
    }

    [Fact]
    public void PortableDtoGraphContainsNoRuntimeOrWebTypes()
    {
        var portableTypes = typeof(GrooveSketchDocument).Assembly.GetTypes()
            .Where(type => type.Namespace == "BasslineGenerator.Documents");
        var forbidden = new[] { "MIDIOutput", "TrackRoute", "ResolvedTrackRoute", "MidiDeviceProfile", "Web", "Routing" };

        foreach (var type in portableTypes)
        foreach (var property in type.GetProperties())
            Assert.DoesNotContain(forbidden, token => property.PropertyType.ToString().Contains(token, StringComparison.OrdinalIgnoreCase));
    }

    private static GrooveSketchDocument MinimalDocument() => new()
    {
        Format = GrooveSketchDocumentSerializer.Format,
        Version = GrooveSketchDocumentSerializer.CurrentVersion,
        Musical = new MusicalDocumentInfo { TempoBpm = 120 },
        Tracks = []
    };

    private static GrooveSketchDocument RepresentativeDocument() => new()
    {
        Format = GrooveSketchDocumentSerializer.Format,
        Version = GrooveSketchDocumentSerializer.CurrentVersion,
        Musical = new MusicalDocumentInfo
        {
            TempoBpm = 120,
            Key = "A",
            Scale = "Minor",
            Style = "Acid",
            Sections =
            [
                new PortableSectionInfo
                {
                    Name = "Main", Style = "Acid", Bars = 4,
                    Behavior = new PortableMusicalDimensions
                    {
                        Movement = 50, Groove = 50, Mutation = 50, Tension = 50, Repetition = 50
                    }
                }
            ],
            Progression = new PortableProgressionInfo
            {
                Id = "acid-driver", Name = "Acid Driver", ChordSequence = ["i", "iv", "i", "v"]
            },
            Motif = new PortableMotifInfo { Name = "Example", Movements = ["Root", "Fifth"] }
        },
        Tracks =
        [
            new PortableTrack
            {
                Id = "main-drums", Name = "Main Drums", Role = "drums",
                Notes = [new PortableNote { MidiNote = 36, StartBeat = 0, DurationBeats = 0.25, Velocity = 110 }]
            },
            new PortableTrack
            {
                Id = "aux-drums", Name = "Aux Drums", Role = "drums",
                Notes = [new PortableNote { MidiNote = 42, StartBeat = 0.5, DurationBeats = 0.25, Velocity = 75 }]
            },
            new PortableTrack
            {
                Id = "atmosphere", Name = "Atmosphere", Role = "atmosphere",
                Notes = [new PortableNote { MidiNote = 60, StartBeat = 0, DurationBeats = 2, Velocity = 80 }]
            }
        ],
        Provenance = new GenerationProvenance
        {
            Seed = 12345,
            EngineVersion = "1.0.0",
            Configuration = new PortableGenerationConfiguration
            {
                RootNote = "A", ScaleType = "Minor", Style = "Acid", Mode = "single",
                Bpm = 120, Bars = 4, RequestedProgression = "acid-driver",
                ProgressionId = "acid-driver", ProgressionName = "Acid Driver",
                ChordSequence = ["i", "iv", "i", "v"], Channel = 0, Velocity = 100,
                VelocityVariation = 0, TimingVariation = 0, Swing = 0, AccentDownbeats = false,
                Sections =
                [
                    new PortableSectionInfo { Name = "Main", Style = "Acid", Bars = 4 }
                ]
            }
        }
    };

    private static GrooveSketchDocument WithTrack(Func<PortableTrack, PortableTrack> update)
    {
        var document = RepresentativeDocument();
        return document with { Tracks = [update(document.Tracks![0]), .. document.Tracks.Skip(1)] };
    }

    private static GrooveSketchDocument WithNote(Func<PortableNote, PortableNote> update)
    {
        var document = RepresentativeDocument();
        var track = document.Tracks![0] with { Notes = [update(document.Tracks[0].Notes![0])] };
        return document with { Tracks = [track, .. document.Tracks.Skip(1)] };
    }

    private static void AssertJsonEquivalent(GrooveSketchDocument expected, GrooveSketchDocument actual)
    {
        using var expectedJson = JsonDocument.Parse(GrooveSketchDocumentSerializer.Serialize(expected));
        using var actualJson = JsonDocument.Parse(GrooveSketchDocumentSerializer.Serialize(actual));
        Assert.True(JsonElement.DeepEquals(expectedJson.RootElement, actualJson.RootElement));
    }
}
