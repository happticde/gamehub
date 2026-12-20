"""Cover dependency drift that previously broke grouped update PRs."""

import importlib.util
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
import unittest


spec = importlib.util.spec_from_file_location("dependencies", Path(__file__).with_name("check-dependencies.py"))
dependencies = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dependencies)


class DependencyTests(unittest.TestCase):
    def fixture(self, root):
        (root / "Directory.Packages.props").write_text(
            '<Project><PropertyGroup><ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>'
            '</PropertyGroup><ItemGroup>'
            '<PackageVersion Include="Microsoft.EntityFrameworkCore.Sqlite" Version="10.0.13" />'
            '<PackageVersion Include="Microsoft.EntityFrameworkCore.Design" Version="10.0.13" />'
            '</ItemGroup></Project>')
        (root / "tests").mkdir()
        (root / "tests/Test.csproj").write_text(
            '<Project><ItemGroup><PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite" />'
            '</ItemGroup></Project>')
        repo = Path(__file__).resolve().parents[2]
        (root / ".devcontainer").mkdir()
        (root / ".devcontainer/Dockerfile").write_text(
            (repo / '.devcontainer/Dockerfile').read_text())
        (root / "services/cli").mkdir(parents=True)
        module = (repo / "services/cli/go.mod").read_text()
        (root / "services/cli/go.mod").write_text(module)
        go_version = re.search(r'^toolchain go(\S+)$', module, re.MULTILINE).group(1)
        for path in ("frontend/Dockerfile", "services/core/Dockerfile", "services/ingest/Dockerfile", "services/mcp/Dockerfile"):
            file = root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(f'FROM golang:{go_version}-bookworm AS builder\n')
        for service, name, runtime in (("core", "Core", "aspnet"), ("ingest", "Ingest", "aspnet"), ("mcp", "Mcp", "runtime")):
            (root / f"services/{service}/GameHub.{name}.csproj").write_text(
                '<Project><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>')
            with (root / f"services/{service}/Dockerfile").open('a') as output:
                output.write(f'FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build\nFROM mcr.microsoft.com/dotnet/{runtime}:10.0-alpine\n')

    def test_runtime_or_sdk_major_drift_and_unversioned_images_are_rejected(self):
        for service, kind, tag in (("core", "aspnet", "11.0-alpine"), ("ingest", "aspnet", "11.0-alpine"),
                                   ("mcp", "runtime", "11.0-alpine"), ("core", "sdk", "11.0"),
                                   ("ingest", "aspnet", "alpine"), ("ingest", "aspnet", "latest")):
            with self.subTest(service=service, kind=kind, tag=tag), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                self.fixture(root)
                path = root / f"services/{service}/Dockerfile"
                path.write_text(re.sub(rf'dotnet/{kind}:10\.0[^\s]*', f'dotnet/{kind}:{tag}', path.read_text()))
                with self.assertRaisesRegex(ValueError, 'image must match target net10.0'):
                    dependencies.check(root)

    def test_runtime_image_must_match_an_explicit_target_framework(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            project = root / 'services/core/GameHub.Core.csproj'
            project.write_text(project.read_text().replace('net10.0', 'net11.0'))
            with self.assertRaisesRegex(ValueError, 'image must match target net11.0'):
                dependencies.check(root)

    def test_shared_versions_apply_to_test_projects(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            dependencies.check(root)

    def test_project_override_or_missing_central_version_fails(self):
        for reference in (
            '<PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite" Version="10.0.2" />',
            '<PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite" VersionOverride="10.0.2" />',
            '<PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite"><Version>10.0.2</Version></PackageReference>',
            '<PackageReference Include="Missing.Package" />',
        ):
            with self.subTest(reference=reference), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                self.fixture(root)
                (root / "tests/Test.csproj").write_text('<Project><ItemGroup>' + reference + '</ItemGroup></Project>')
                with self.assertRaises(ValueError):
                    dependencies.check(root)

    def test_ef_packages_cannot_drift(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            file = root / 'Directory.Packages.props'
            file.write_text(file.read_text().replace('10.0.13', '10.0.2', 1))
            with self.assertRaisesRegex(ValueError, 'must match EF Core'):
                dependencies.check(root)

    def test_isolated_proof_uses_nearest_manifest_without_changing_production(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            proof = root / "tools/proof"
            proof.mkdir(parents=True)
            manifest = proof / "Directory.Packages.props"
            manifest.write_text('<Project><PropertyGroup><ManagePackageVersionsCentrally>true'
                                '</ManagePackageVersionsCentrally></PropertyGroup><ItemGroup>'
                                '<PackageVersion Include="Proof.Package" Version="1.0.0" />'
                                '</ItemGroup></Project>')
            project = proof / "Proof.csproj"
            project.write_text('<Project><ItemGroup><PackageReference Include="Proof.Package" />'
                               '</ItemGroup></Project>')
            dependencies.check(root)
            # Production cannot consume the proof-only dependency via the root manifest.
            (root / "tests/Test.csproj").write_text(project.read_text())
            with self.assertRaisesRegex(ValueError, 'missing central version for Proof.Package'):
                dependencies.check(root)

    def test_isolated_proof_cannot_bypass_dependency_rules(self):
        for invalid_manifest in (
            '<Project><PropertyGroup><ManagePackageVersionsCentrally>false'
            '</ManagePackageVersionsCentrally></PropertyGroup></Project>',
            '<Project><PropertyGroup><ManagePackageVersionsCentrally>true'
            '</ManagePackageVersionsCentrally></PropertyGroup><ItemGroup>'
            '<PackageVersion Include="Microsoft.EntityFrameworkCore.Sqlite" Version="10.0.13" />'
            '<PackageVersion Include="Microsoft.EntityFrameworkCore.Design" Version="10.0.2" />'
            '</ItemGroup></Project>',
        ):
            with self.subTest(manifest=invalid_manifest), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                self.fixture(root)
                proof = root / "tools/proof"
                proof.mkdir(parents=True)
                (proof / "Directory.Packages.props").write_text(invalid_manifest)
                (proof / "Proof.csproj").write_text('<Project />')
                with self.assertRaises(ValueError):
                    dependencies.check(root)

    def test_devcontainer_tool_follows_a_bot_update_without_a_second_version_pin(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            file = root / 'Directory.Packages.props'
            dockerfile = (root / '.devcontainer/Dockerfile').read_text()
            command = re.search(r'RUN DOTNET_EF_VERSION="\$\((.*?)\)"', dockerfile, re.DOTALL).group(1)
            command = command.replace('/tmp/Directory.Packages.props', str(file))
            for version in ('10.0.13', '10.0.14'):
                file.write_text(file.read_text().replace('10.0.13', version))
                dependencies.check(root)
                result = subprocess.run(['bash', '-e', '-o', 'pipefail', '-c', command],
                                        check=True, text=True, capture_output=True)
                self.assertEqual(result.stdout.strip(), version)

    def test_a_static_ef_tool_pin_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root)
            file = root / '.devcontainer/Dockerfile'
            file.write_text(file.read_text() + '\nARG DOTNET_EF_VERSION=10.0.13\n')
            with self.assertRaisesRegex(ValueError, 'must come from Directory.Packages.props'):
                dependencies.check(root)

    def test_alpine_runtimes_require_patched_busybox_even_on_stale_mirrors(self):
        root = Path(__file__).resolve().parents[2]
        for service in ('core', 'ingest', 'mcp'):
            runtime = (root / f'services/{service}/Dockerfile').read_text().rsplit('\nFROM ', 1)[-1]
            packages = [arg for line in runtime.replace('\\\n', ' ').splitlines()
                        if line.startswith('RUN apk add ') for arg in shlex.split(line)]
            for package in ('busybox', 'busybox-binsh', 'ssl_client'):
                with self.subTest(service=service, package=package):
                    self.assertIn(f'{package}>=1.37.0-r35', packages)

    def test_images_wait_for_all_source_checks(self):
        workflow = (Path(__file__).resolve().parents[2] / '.github/workflows/checks.yml').read_text()
        image_job = workflow.split('\n  images:\n', 1)[1].split('\n  required:\n', 1)[0]
        needs = image_job.split('needs: [', 1)[1].split(']', 1)[0]
        self.assertEqual({value.strip() for value in needs.split(',')},
                         {'select', 'workflow', 'gitleaks', 'semgrep', 'dependencies', 'backend', 'frontend', 'cli', 'docs'})
        self.assertIn("!contains(needs.*.result, 'failure')", image_job)
        self.assertIn("!contains(needs.*.result, 'cancelled')", image_job)
        self.assertIn("needs.select.outputs.images == 'true'", image_job)

    def test_a_go_builder_cannot_keep_an_older_toolchain(self):
        for path in ('frontend/Dockerfile', '.devcontainer/Dockerfile'):
            with self.subTest(path=path), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                self.fixture(root)
                file = root / path
                file.write_text(re.sub(r'FROM golang:[^\s-]+-', 'FROM golang:1.26.0-', file.read_text()))
                with self.assertRaisesRegex(ValueError, 'Go builders must match'):
                    dependencies.check(root)
