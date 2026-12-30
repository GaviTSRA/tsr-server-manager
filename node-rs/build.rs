fn main() {
    println!("cargo:rerun-if-changed=migrations");
    println!("cargo:rerun-if-changed=../proto");
    tonic_prost_build::configure()
        .type_attribute(
            "node.ServerTypesResponse.Manifest",
            "#[derive(serde::Serialize, serde::Deserialize)]",
        )
        .type_attribute(
            "node.ServerTypesResponse.Manifest",
            "#[serde(rename_all=\"camelCase\")]",
        )
        .type_attribute(
            "node.ServerTypesResponse.Manifest.ManifestServerOption",
            "#[derive(serde::Serialize, serde::Deserialize)]",
        )
        .field_attribute(
            "node.ServerTypesResponse.Manifest.ManifestServerOption.options",
            "#[serde(default)]",
        )
        .field_attribute(
            "node.ServerTypesResponse.Manifest.ManifestServerOption.type",
            "#[serde(with = \"crate::server_types::option_type_as_str\")]",
        )
        .type_attribute(
            "node.ServerTypesResponse.Manifest.ManifestServerOption.ManifestServerOptionType",
            "#[derive(serde::Serialize, serde::Deserialize)]",
        )
        .compile_protos(
            &[
                "../proto/common.proto",
                "../proto/node.proto",
                "../proto/auth.proto",
                "../proto/server.proto",
                "../proto/server_power.proto",
                "../proto/server_limits.proto",
                "../proto/server_startup.proto",
                "../proto/server_network.proto",
                "../proto/server_logs.proto",
                "../proto/server_users.proto",
            ],
            &["../proto"],
        )
        .unwrap();
}
