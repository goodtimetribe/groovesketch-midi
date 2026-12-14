using System.Text.Json;
using System.Text.Json.Serialization;

namespace BasslineGenerator.Documents;

/// <summary>Validates portable GrooveSketch documents.</summary>
public static class GrooveSketchDocumentValidator
{
    public static void Validate(GrooveSketchDocument? document)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (document.Format != GrooveSketchDocumentSerializer.Format)
            throw new ArgumentException($"Document format must be '{GrooveSketchDocumentSerializer.Format}'.", nameof(document));
        if (document.Version != GrooveSketchDocumentSerializer.CurrentVersion)
            throw new ArgumentException($"Document version {document.Version} is not supported.", nameof(document));
        if (document.Musical is null) throw new ArgumentException("Document musical information is required.", nameof(document));
        if (document.Tracks is null) throw new ArgumentException("Document tracks are required.", nameof(document));

        ValidateMusical(document.Musical);
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var track in document.Tracks)
        {
            if (track is null) throw new ArgumentException("Document tracks cannot contain null entries.", nameof(document));
            if (string.IsNullOrWhiteSpace(track.Id)) throw new ArgumentException("Track ID is required.", nameof(document));
            if (!ids.Add(track.Id)) throw new ArgumentException($"Track ID '{track.Id}' is duplicated.", nameof(document));
            if (string.IsNullOrWhiteSpace(track.Name)) throw new ArgumentException($"Track '{track.Id}' name is required.", nameof(document));
            if (track.Role is not null && string.IsNullOrWhiteSpace(track.Role))
                throw new ArgumentException($"Track '{track.Id}' role cannot be empty.", nameof(document));
            if (track.Notes is null) throw new ArgumentException($"Track '{track.Id}' notes are required.", nameof(document));
            foreach (var note in track.Notes) ValidateNote(note, track.Id);
        }

        if (document.Provenance is { } provenance)
        {
            if (provenance.EngineVersion is not null && string.IsNullOrWhiteSpace(provenance.EngineVersion))
                throw new ArgumentException("Provenance engineVersion cannot be empty.", nameof(document));
            if (provenance.Configuration is { } configuration) ValidateConfiguration(configuration);
        }
    }

    private static void ValidateMusical(MusicalDocumentInfo musical)
    {
        if (!double.IsFinite(musical.TempoBpm) || musical.TempoBpm <= 0)
            throw new ArgumentException("Musical tempoBpm must be finite and positive.", nameof(musical));
        ValidateOptionalText(musical.Key, "Musical key");
        ValidateOptionalText(musical.Scale, "Musical scale");
        ValidateOptionalText(musical.Style, "Musical style");
        ValidateSections(musical.Sections, "Musical sections");
        if (musical.Progression is { } progression) ValidateProgression(progression);
        if (musical.Motif is { } motif) ValidateMotif(motif);
    }

    private static void ValidateSections(IReadOnlyList<PortableSectionInfo>? sections, string field)
    {
        if (sections is null) return;
        long totalBars = 0;
        foreach (var section in sections)
        {
            if (section is null) throw new ArgumentException($"{field} cannot contain null entries.", nameof(sections));
            if (string.IsNullOrWhiteSpace(section.Name)) throw new ArgumentException($"{field} section name is required.", nameof(sections));
            if (string.IsNullOrWhiteSpace(section.Style)) throw new ArgumentException($"{field} section style is required.", nameof(sections));
            if (section.Bars is < 1 or > 512) throw new ArgumentOutOfRangeException(nameof(sections), "Section bars must be between 1 and 512.");
            totalBars += section.Bars;
            if (totalBars > 4096) throw new ArgumentOutOfRangeException(nameof(sections), "Sections cannot exceed 4096 total bars.");
            if (section.Behavior is { } behavior) ValidateDimensions(behavior, field);
        }
    }

    private static void ValidateProgression(PortableProgressionInfo progression)
    {
        ValidateOptionalText(progression.Id, "Progression ID");
        ValidateOptionalText(progression.Name, "Progression name");
        if (progression.ChordSequence is null || progression.ChordSequence.Count == 0)
            throw new ArgumentException("Progression chordSequence is required.", nameof(progression));
        if (progression.ChordSequence.Any(string.IsNullOrWhiteSpace))
            throw new ArgumentException("Progression chordSequence entries cannot be empty.", nameof(progression));
    }

    private static void ValidateMotif(PortableMotifInfo motif)
    {
        if (string.IsNullOrWhiteSpace(motif.Name)) throw new ArgumentException("Motif name is required.", nameof(motif));
        if (motif.Movements is null || motif.Movements.Count == 0)
            throw new ArgumentException("Motif movements are required.", nameof(motif));
        if (motif.Movements.Any(string.IsNullOrWhiteSpace))
            throw new ArgumentException("Motif movements cannot be empty.", nameof(motif));
    }

    private static void ValidateConfiguration(PortableGenerationConfiguration configuration)
    {
        if (string.IsNullOrWhiteSpace(configuration.RootNote)) throw new ArgumentException("Provenance rootNote is required.", nameof(configuration));
        if (string.IsNullOrWhiteSpace(configuration.ScaleType)) throw new ArgumentException("Provenance scaleType is required.", nameof(configuration));
        if (string.IsNullOrWhiteSpace(configuration.Style)) throw new ArgumentException("Provenance style is required.", nameof(configuration));
        if (configuration.Mode is not ("single" or "custom" or "arrangement"))
            throw new ArgumentException("Provenance mode must be single, custom, or arrangement.", nameof(configuration));
        if (configuration.Bpm is < 30 or > 300) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance BPM must be between 30 and 300.");
        if (configuration.Bars is < 1 or > 512) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance bars must be between 1 and 512.");
        ValidateOptionalText(configuration.RequestedProgression, "Provenance requestedProgression");
        if (string.IsNullOrWhiteSpace(configuration.ProgressionId)) throw new ArgumentException("Provenance progressionId is required.", nameof(configuration));
        if (string.IsNullOrWhiteSpace(configuration.ProgressionName)) throw new ArgumentException("Provenance progressionName is required.", nameof(configuration));
        if (configuration.ChordSequence is null || configuration.ChordSequence.Count == 0 || configuration.ChordSequence.Any(string.IsNullOrWhiteSpace))
            throw new ArgumentException("Provenance chordSequence is required and cannot contain empty entries.", nameof(configuration));
        if (configuration.Channel is < 0 or > 15) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance channel must be between 0 and 15.");
        if (configuration.Velocity is < 1 or > 127) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance velocity must be between 1 and 127.");
        if (configuration.VelocityVariation is < 0 or > 127) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance velocityVariation must be between 0 and 127.");
        if (configuration.TimingVariation is < 0 or > 30) throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance timingVariation must be between 0 and 30.");
        if (!double.IsFinite(configuration.Swing) || configuration.Swing is < 0 or > 0.5)
            throw new ArgumentOutOfRangeException(nameof(configuration), "Provenance swing must be between 0 and 0.5.");
        ValidateOptionalDimension(configuration.Movement, "Provenance movement");
        ValidateOptionalDimension(configuration.Groove, "Provenance groove");
        ValidateOptionalDimension(configuration.Mutation, "Provenance mutation");
        ValidateOptionalDimension(configuration.Tension, "Provenance tension");
        ValidateOptionalDimension(configuration.Repetition, "Provenance repetition");
        ValidateSections(configuration.Sections, "Provenance sections");
    }

    private static void ValidateNote(PortableNote? note, string trackId)
    {
        if (note is null) throw new ArgumentException($"Track '{trackId}' cannot contain null notes.", nameof(trackId));
        if (note.MidiNote is < 0 or > 127) throw new ArgumentOutOfRangeException(nameof(note.MidiNote), $"Track '{trackId}' contains an invalid MIDI note.");
        if (!double.IsFinite(note.StartBeat) || note.StartBeat < 0)
            throw new ArgumentOutOfRangeException(nameof(note.StartBeat), $"Track '{trackId}' contains an invalid startBeat.");
        if (!double.IsFinite(note.DurationBeats) || note.DurationBeats <= 0)
            throw new ArgumentOutOfRangeException(nameof(note.DurationBeats), $"Track '{trackId}' contains an invalid durationBeats.");
        if (note.Velocity is < 1 or > 127)
            throw new ArgumentOutOfRangeException(nameof(note.Velocity), $"Track '{trackId}' contains an invalid velocity.");
    }

    private static void ValidateDimensions(PortableMusicalDimensions dimensions, string field)
    {
        ValidateDimension(dimensions.Movement, $"{field} movement");
        ValidateDimension(dimensions.Groove, $"{field} groove");
        ValidateDimension(dimensions.Mutation, $"{field} mutation");
        ValidateDimension(dimensions.Tension, $"{field} tension");
        ValidateDimension(dimensions.Repetition, $"{field} repetition");
    }

    private static void ValidateOptionalDimension(int? value, string field)
    {
        if (value is not null) ValidateDimension(value.Value, field);
    }

    private static void ValidateDimension(int value, string field)
    {
        if (value is < 0 or > 100) throw new ArgumentOutOfRangeException(nameof(value), $"{field} must be between 0 and 100.");
    }

    private static void ValidateOptionalText(string? value, string field)
    {
        if (value is not null && string.IsNullOrWhiteSpace(value))
            throw new ArgumentException($"{field} cannot be empty.", field);
    }
}

/// <summary>Serializes and deserializes versioned portable GrooveSketch documents.</summary>
public static class GrooveSketchDocumentSerializer
{
    public const string Format = "groovesketch.document";
    public const int CurrentVersion = 1;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        WriteIndented = true
    };

    public static string Serialize(GrooveSketchDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);
        GrooveSketchDocumentValidator.Validate(document);
        return JsonSerializer.Serialize(document, JsonOptions);
    }

    public static GrooveSketchDocument Deserialize(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) throw new FormatException("Portable document JSON is required.");
        GrooveSketchDocument? document;
        try
        {
            document = JsonSerializer.Deserialize<GrooveSketchDocument>(json, JsonOptions);
        }
        catch (JsonException ex)
        {
            throw new FormatException("Portable document JSON is malformed.", ex);
        }

        if (document is null) throw new FormatException("Portable document JSON did not contain a document.");
        try
        {
            GrooveSketchDocumentValidator.Validate(document);
        }
        catch (ArgumentException ex)
        {
            throw new FormatException($"Portable document is invalid: {ex.Message}", ex);
        }
        return document;
    }
}
