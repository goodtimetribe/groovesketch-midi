using System.Text.Json;
using System.Text.Json.Nodes;
using BasslineGenerator.Documents;
using Json.Schema;

namespace BasslineGenerator.Tests;

public sealed class PortableDocumentSchemaTests
{
    public static IEnumerable<object[]> ValidFixtures() =>
    [
        ["minimal-v1.json"],
        ["generated-v1.json"],
        ["extensible-tracks-v1.json"]
    ];

    [Theory]
    [MemberData(nameof(ValidFixtures))]
    public void ValidFixturesPassSchemaAndCoreValidation(string fixtureName)
    {
        var json = ReadFixture(fixtureName);
        AssertSchemaValid(json);

        var document = GrooveSketchDocumentSerializer.Deserialize(json);
        Assert.Equal("groovesketch.document", document.Format);
        Assert.Equal(1, document.Version);
        Assert.NotNull(document.Musical);
        Assert.NotNull(document.Tracks);
    }

    [Fact]
    public void ExtensibleTracksFixturePreservesOrderRolesAndNotes()
    {
        var document = GrooveSketchDocumentSerializer.Deserialize(ReadFixture("extensible-tracks-v1.json"));

        Assert.Equal(["main-drums", "aux-drums", "atmosphere", "free-form-aux"],
            document.Tracks!.Select(track => track.Id));
        Assert.Equal(["drums", "drums", "atmosphere", null],
            document.Tracks!.Select(track => track.Role));
        Assert.All(document.Tracks!, track => Assert.NotEmpty(track.Notes!));
        Assert.Equal(36, document.Tracks![0].Notes![0].MidiNote);
    }

    [Fact]
    public void GeneratedFixturePreservesMusicalMetadataAndProvenance()
    {
        var document = GrooveSketchDocumentSerializer.Deserialize(ReadFixture("generated-v1.json"));

        Assert.Equal(126, document.Musical!.TempoBpm);
        Assert.Equal("acid-driver", document.Musical.Progression!.Id);
        Assert.Equal(["i", "iv", "i", "v"], document.Musical.Progression.ChordSequence);
        Assert.Equal(12345, document.Provenance!.Seed);
        Assert.Equal(120, document.Provenance.Configuration!.Bpm);
    }

    [Fact]
    public void ExtensibleFixtureRoundTripsThroughCoreWithoutSemanticLoss()
    {
        var original = GrooveSketchDocumentSerializer.Deserialize(ReadFixture("extensible-tracks-v1.json"));
        var roundTripped = GrooveSketchDocumentSerializer.Deserialize(
            GrooveSketchDocumentSerializer.Serialize(original));

        using var originalJson = JsonDocument.Parse(GrooveSketchDocumentSerializer.Serialize(original));
        using var roundTrippedJson = JsonDocument.Parse(GrooveSketchDocumentSerializer.Serialize(roundTripped));

        Assert.True(JsonElement.DeepEquals(originalJson.RootElement, roundTrippedJson.RootElement));
    }

    [Theory]
    [MemberData(nameof(InvalidSchemaCases))]
    public void RepresentativeInvalidDocumentsFailSchemaValidation(string name, string json)
    {
        using var parsed = JsonDocument.Parse(json);
        var result = Schema.Value.Evaluate(parsed.RootElement);

        Assert.False(result.IsValid, $"{name} unexpectedly passed schema validation.");
    }

    public static IEnumerable<object[]> InvalidSchemaCases()
    {
        const string note = """
            {
              "midiNote": 60,
              "startBeat": 0,
              "durationBeats": 1,
              "velocity": 100
            }
            """;

        string Document(string musical = """{"tempoBpm":120}""", string track = """{"id":"track","name":"Track","notes":[]}""") =>
            $$"""
            {
              "format": "groovesketch.document",
              "version": 1,
              "musical": {{musical}},
              "tracks": [{{track}}]
            }
            """;

        yield return ["wrong format", Document().Replace("groovesketch.document", "other.document")];
        yield return ["unsupported version", Document().Replace("\"version\": 1", "\"version\": 2")];
        yield return ["missing musical", Document().Replace("\"musical\": {\"tempoBpm\":120},", "")];
        yield return ["empty track ID", Document(track: """{"id":"","name":"Track","notes":[]}""")];
        yield return ["MIDI note below range", Document(track: $$"""{"id":"track","name":"Track","notes":[{{note.Replace("\"midiNote\": 60", "\"midiNote\": -1")}}]}""")];
        yield return ["velocity above range", Document(track: $$"""{"id":"track","name":"Track","notes":[{{note.Replace("\"velocity\": 100", "\"velocity\": 128")}}]}""")];
        yield return ["negative start beat", Document(track: $$"""{"id":"track","name":"Track","notes":[{{note.Replace("\"startBeat\": 0", "\"startBeat\": -1")}}]}""")];
        yield return ["non-positive duration", Document(track: $$"""{"id":"track","name":"Track","notes":[{{note.Replace("\"durationBeats\": 1", "\"durationBeats\": 0")}}]}""")];
        yield return ["non-positive tempo", Document(musical: """{"tempoBpm":0}""")];
    }

    [Fact]
    public void DuplicateTrackIdsRemainCoreSemanticValidation()
    {
        var json = ReadFixture("extensible-tracks-v1.json")
            .Replace("\"id\": \"aux-drums\"", "\"id\": \"main-drums\"");

        AssertSchemaValid(json);
        Assert.Throws<FormatException>(() => GrooveSketchDocumentSerializer.Deserialize(json));
    }

    [Fact]
    public void UnknownPropertiesRemainCompatibleWithMilestoneAReaderBehavior()
    {
        var json = ReadFixture("minimal-v1.json").Replace(
            "\"tracks\": []",
            "\"tracks\": [],\n  \"futureMetadata\": {\"example\": true}");

        AssertSchemaValid(json);
        Assert.NotNull(GrooveSketchDocumentSerializer.Deserialize(json));
    }

    private static readonly Lazy<JsonSchema> Schema = new(() =>
        JsonSchema.FromText(File.ReadAllText(Path.Combine(
            AppContext.BaseDirectory, "schemas", "groovesketch-document-v1.schema.json"))));

    private static void AssertSchemaValid(string json)
    {
        using var parsed = JsonDocument.Parse(json);
        var result = Schema.Value.Evaluate(parsed.RootElement);
        Assert.True(result.IsValid, result.ToString());
    }

    private static string ReadFixture(string name) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "fixtures", "documents", name));
}
