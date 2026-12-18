prepare_steps([
    #{id: "check_update", text: "Check for update", type: "basic"},
    #{id: "download_update", text: "Download update", type: "progress"},
    #{id: "extract_update", text: "Extract update", type: "basic"},
    #{id: "cleanup", text: "Cleanup", type: "basic"},
    #{id: "create_save", text: "Create save", type: "basic"},
]);

start_step("check_update");
let target_version = VERSION;
if target_version == "" {
    let versions = http_get_json("https://factorio.com/api/latest-releases");
    target_version = versions.stable.headless;
}

let local_version = "";
if file_exists("bin/x64/factorio") {
    let output = run_command("bin/x64/factorio", ["--version"]);
    local_version = regex_match(output, "Version: ([0-9.]+) \\(build");
}

print_step(`Local version:  ${local_version}`);
print_step(`Target version: ${target_version}`);

if target_version != local_version {
    start_step("download_update");
    let archive = `factorio_headless_${target_version}.tar.xz`;
    http_get_file(`https://factorio.com/get-download/${target_version}/headless/linux64`, archive, true);

    start_step("extract_update");
    extract_file(archive, ".", 1);

    start_step("cleanup");
    remove_file(archive);
} else {
    skip_steps(["download_update", "extract_update", "cleanup"]);
}

if !file_exists(SAVENAME) {
    start_step("create_save");
    run_command("bin/x64/factorio", ["--create", SAVENAME]);
} else {
    skip_steps(["create_save"]);
}

ready();
