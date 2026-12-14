namespace BasslineGenerator.Documents;

/// <summary>Portable, versioned musical content independent of runtime playback state.</summary>
public sealed record GrooveSketchDocument
{
    public string Format { get; init; } = "";
    public int Version { get; init; }
    public MusicalDocumentInfo? Musical { get; init; }
    public IReadOnlyList<PortableTrack>? Tracks { get; init; }
    public GenerationProvenance? Provenance { get; init; }
}

/// <summary>Current musical state represented by a portable document.</summary>
public sealed record MusicalDocumentInfo
{
    public double TempoBpm { get; init; }
    public string? Key { get; init; }
    public string? Scale { get; init; }
    public string? Style { get; init; }
    public IReadOnlyList<PortableSectionInfo>? Sections { get; init; }
    public PortableProgressionInfo? Progression { get; init; }
    public PortableMotifInfo? Motif { get; init; }
}

/// <summary>A stable musical track identity and its authoritative note content.</summary>
public sealed record PortableTrack
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public string? Role { get; init; }
    public IReadOnlyList<PortableNote>? Notes { get; init; }
}

/// <summary>A beat-based MIDI note event in a portable document.</summary>
public sealed record PortableNote
{
    public int MidiNote { get; init; }
    public double StartBeat { get; init; }
    public double DurationBeats { get; init; }
    public int Velocity { get; init; }
}

/// <summary>A portable projection of a musical section.</summary>
public sealed record PortableSectionInfo
{
    public string Name { get; init; } = "";
    public string Style { get; init; } = "";
    public int Bars { get; init; }
    public PortableMusicalDimensions? Behavior { get; init; }
}

/// <summary>Portable progression information independent of the internal catalog.</summary>
public sealed record PortableProgressionInfo
{
    public string? Id { get; init; }
    public string? Name { get; init; }
    public IReadOnlyList<string>? ChordSequence { get; init; }
}

/// <summary>Portable projection of a generated motif.</summary>
public sealed record PortableMotifInfo
{
    public string Name { get; init; } = "";
    public IReadOnlyList<string>? Movements { get; init; }
}

/// <summary>Portable projection of section behavior values.</summary>
public sealed record PortableMusicalDimensions
{
    public int Movement { get; init; }
    public int Groove { get; init; }
    public int Mutation { get; init; }
    public int Tension { get; init; }
    public int Repetition { get; init; }
}

/// <summary>Historical generation information; it is not current playback configuration.</summary>
public sealed record GenerationProvenance
{
    public int? Seed { get; init; }
    public string? EngineVersion { get; init; }
    public PortableGenerationConfiguration? Configuration { get; init; }
}

/// <summary>A deliberate portable projection of generator configuration.</summary>
public sealed record PortableGenerationConfiguration
{
    public string RootNote { get; init; } = "";
    public string ScaleType { get; init; } = "";
    public string Style { get; init; } = "";
    public string Mode { get; init; } = "";
    public int Bpm { get; init; }
    public int Bars { get; init; }
    public string? RequestedProgression { get; init; }
    public string ProgressionId { get; init; } = "";
    public string ProgressionName { get; init; } = "";
    public IReadOnlyList<string>? ChordSequence { get; init; }
    /// <summary>Historical MIDI channel used by the generator, not a playback route.</summary>
    public int Channel { get; init; }
    public int Velocity { get; init; }
    public int VelocityVariation { get; init; }
    public int TimingVariation { get; init; }
    public double Swing { get; init; }
    public bool AccentDownbeats { get; init; }
    public int? Movement { get; init; }
    public int? Groove { get; init; }
    public int? Mutation { get; init; }
    public int? Tension { get; init; }
    public int? Repetition { get; init; }
    public IReadOnlyList<PortableSectionInfo>? Sections { get; init; }
}
