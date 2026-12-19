using System.Diagnostics;
using System.Text;
using Melanchall.DryWetMidi.Core;

namespace BasslineGenerator.Tests;

public class CliArgumentTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), $"bassline-cli-{Guid.NewGuid():N}");

    public CliArgumentTests() => Directory.CreateDirectory(directory);

    [Fact]
    public async Task NamedOptionsGenerateWithoutPrompts()
    {
        var result = await Run("", "--mode", "single", "--style", "acid", "--key", "C#",
            "--scale", "minor", "--bpm", "140", "--bars", "2", "--progression", "i - VI - III - VII", "--seed", "42", "--yes");

        Assert.Equal(0, result.ExitCode);
        Assert.DoesNotContain("Generate MIDI?", result.Output);
        Assert.DoesNotContain("Select progression", result.Output);
        Assert.DoesNotContain("Mode: 1.", result.Output);
        Assert.DoesNotContain("Style: 1.", result.Output);
        Assert.DoesNotContain("Key (e.g.", result.Output);
        Assert.DoesNotContain("Scale: 1.", result.Output);
        Assert.DoesNotContain("BPM (30–300):", result.Output);
        Assert.DoesNotContain("Bars (1–512):", result.Output);
        Assert.Contains("Style: Acid", result.Output);
        Assert.Contains("Key: C#\nScale: Minor\nBars: 2\nBPM: 140", result.Output);
        Assert.Contains("Progression: i - VI - III - VII", result.Output);
        Assert.Contains("Seed: 42", result.Output);
        var files = Directory.GetFiles(directory, "*.mid");
        var file = Assert.Single(files);
        Assert.Contains(file, result.Output);
        Assert.Equal(MidiFileFormat.MultiTrack, MidiFile.Read(file).OriginalFormat);
        var replay = await Run("", "--mode", "single", "--style", "acid", "--key", "C#",
            "--scale", "minor", "--bpm", "140", "--bars", "2", "--progression", "i - VI - III - VII", "--seed", "42", "--yes");
        Assert.Equal(0, replay.ExitCode);
        var replayFiles = Directory.GetFiles(directory, "*.mid");
        Assert.Equal(2, replayFiles.Length);
        Assert.Equal(await File.ReadAllBytesAsync(file), await File.ReadAllBytesAsync(replayFiles.Single(path => path != file)));
    }

    [Theory]
    [InlineData("Machine World")]
    [InlineData("machine-world")]
    public async Task CuratedProgressionNamesAndIdsWorkInCli(string progression)
    {
        var result = await Run("", "--mode", "single", "--style", "acid", "--key", "A",
            "--scale", "minor", "--bpm", "140", "--bars", "1", "--progression", progression, "--yes");
        Assert.Equal(0, result.ExitCode);
        Assert.Contains("Progression: i - III - iv - VII", result.Output);
        Assert.Single(Directory.GetFiles(directory, "*.mid"));
    }

    [Theory]
    [InlineData("Phrygian")]
    [InlineData("Major Pentatonic")]
    [InlineData("Blues")]
    public async Task NewScaleNamesWorkInCli(string scale)
    {
        var result = await Run("", "--mode", "single", "--style", "acid", "--key", "A",
            "--scale", scale, "--bpm", "140", "--bars", "1", "--progression", "random", "--yes");
        Assert.Equal(0, result.ExitCode);
        Assert.Contains($"Scale: {scale}", result.Output);
        Assert.Single(Directory.GetFiles(directory, "*.mid"));
    }

    [Fact]
    public async Task OmittedOptionsArePromptedAndNumericOptionsWork()
    {
        var result = await Run("Bb\n120\nY\n", "--mode=1", "--style=2", "--scale=2",
            "--bars=1", "--progression=1");

        Assert.Equal(0, result.ExitCode);
        Assert.Contains("Key (e.g. A, C#, Bb):", result.Output);
        Assert.Contains("BPM (30–300):", result.Output);
        Assert.Contains("Generate MIDI? (Y/N):", result.Output);
        Assert.DoesNotContain("Mode: 1.", result.Output);
        Assert.DoesNotContain("Style: 1.", result.Output);
        Assert.DoesNotContain("Select progression", result.Output);
        Assert.Contains("Style: Pop", result.Output);
        Assert.Contains("Key: Bb", result.Output);
        Assert.Single(Directory.GetFiles(directory, "*.mid"));
    }

    [Fact]
    public async Task ArrangementOptionsAndNegativeConfirmationWork()
    {
        var args = new[] { "--mode", "arrangement", "--key", "A", "--scale", "major",
            "--bpm", "120", "--bars", "1", "--progression", "random", "--confirm" };
        var declined = await Run("", [.. args, "no"]);
        Assert.Equal(0, declined.ExitCode);
        Assert.Empty(Directory.GetFiles(directory, "*.mid"));

        var accepted = await Run("", [.. args, "yes"]);
        Assert.Equal(0, accepted.ExitCode);
        Assert.Contains("Bars: 6", accepted.Output);
        Assert.DoesNotContain("Style: 1.", accepted.Output);
        Assert.Single(Directory.GetFiles(directory, "*.mid"));
    }

    [Theory]
    [InlineData("--help")]
    [InlineData("-h")]
    public async Task HelpListsOptionsWithoutPrompting(string option)
    {
        var result = await Run("", option);
        Assert.Equal(0, result.ExitCode);
        foreach (var name in new[] { "--mode", "--style", "--key", "--scale", "--bpm", "--bars", "--progression", "--seed", "--confirm", "--yes", "--help" })
            Assert.Contains(name, result.Output);
        Assert.Contains("i - VI - III - VII", result.Output);
        Assert.Empty(Directory.GetFiles(directory, "*.mid"));
    }

    [Theory]
    [InlineData("--bpm", "29")]
    [InlineData("--bpm", "301")]
    [InlineData("--bars", "513")]
    [InlineData("--key", "H")]
    [InlineData("--scale", "unknown")]
    [InlineData("--progression", "missing")]
    [InlineData("--seed", "2147483648")]
    [InlineData("--confirm", "maybe")]
    [InlineData("--unknown", "value")]
    [InlineData("--bars", "")]
    public async Task InvalidOptionsFailWithoutGenerating(string option, string value)
    {
        var result = await Run("", option, value);
        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains("--help", result.Error);
        Assert.Empty(Directory.GetFiles(directory, "*.mid"));
    }

    [Fact]
    public async Task IncompatibleAndDuplicateOptionsFail()
    {
        foreach (var args in new[]
        {
            new[] { "--mode", "arrangement", "--style", "acid" },
            new[] { "--mode", "arrangement", "--bars", "513" },
            new[] { "--yes", "--confirm", "no" },
            new[] { "--yes=no" },
            new[] { "--key" }
        })
        {
            var result = await Run("", args);
            Assert.NotEqual(0, result.ExitCode);
            Assert.NotEmpty(result.Error);
        }

        Assert.Empty(Directory.GetFiles(directory, "*.mid"));
    }

    [Fact]
    public async Task EndOfInputFailsWithoutGenerating()
    {
        var result = await Run("", "--mode", "single");
        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains("Input ended", result.Error);
        Assert.Empty(Directory.GetFiles(directory, "*.mid"));
    }

    private async Task<(int ExitCode, string Output, string Error)> Run(string input, params string[] args)
    {
        var startInfo = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = directory,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        startInfo.ArgumentList.Add("exec");
        startInfo.ArgumentList.Add("--runtimeconfig");
        startInfo.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "BasslineGenerator.Tests.runtimeconfig.json"));
        startInfo.ArgumentList.Add("--depsfile");
        startInfo.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "BasslineGenerator.Tests.deps.json"));
        startInfo.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "BasslineGenerator.Cli.dll"));
        foreach (var arg in args) startInfo.ArgumentList.Add(arg);
        using var process = Process.Start(startInfo)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync();
        return (process.ExitCode, await output, await error);
    }

    public void Dispose() => Directory.Delete(directory, recursive: true);
}
