use serde::Serialize;

#[derive(Serialize)]
struct NavigationData {
    distance_meters: f64,
    bearing_degrees: f64,
    status: String,
}

#[tauri::command]
fn calculate_ar_target(
    courier_lat: f64,
    courier_lng: f64,
    target_lat: f64,
    target_lng: f64,
) -> NavigationData {
    let r = 6371000.0_f64;
    let phi1 = courier_lat.to_radians();
    let phi2 = target_lat.to_radians();
    let delta_phi = (target_lat - courier_lat).to_radians();
    let delta_lambda = (target_lng - courier_lng).to_radians();

    let a = (delta_phi / 2.0).sin().powi(2)
        + phi1.cos() * phi2.cos() * (delta_lambda / 2.0).sin().powi(2);
    let c = 2.0 * a.sqrt().atan2((1.0 - a).sqrt());
    let distance_meters = r * c;

    let y = delta_lambda.sin() * phi2.cos();
    let x = phi1.cos() * phi2.sin() - phi1.sin() * phi2.cos() * delta_lambda.cos();
    let bearing_rad = y.atan2(x);
    let bearing_degrees = (bearing_rad.to_degrees() + 360.0) % 360.0;

    let status = if distance_meters <= 15.0 {
        "Tiba di Rumah Tujuan!".to_string()
    } else if distance_meters <= 150.0 {
        "Dekat Tujuan - Lihat Panah Merah AR".to_string()
    } else {
        "Menuju Lokasi via Peta".to_string()
    };

    NavigationData {
        distance_meters: (distance_meters * 10.0).round() / 10.0,
        bearing_degrees: (bearing_degrees * 10.0).round() / 10.0,
        status,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![calculate_ar_target])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
