shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap;
uniform vec4 albedo_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float roughness_val : hint_range(0.0, 1.0) = 0.72;

// 2 = Z-up mesh local space (Sketchfab FBX->GLB like nulla.glb), 1 = Y-up mesh local space
uniform int up_axis = 2;
uniform float model_height = 1.50;

uniform float left_leg_pitch = 0.0;
uniform float right_leg_pitch = 0.0;
uniform float left_arm_pitch = 0.0;
uniform float right_arm_pitch = 0.45;
uniform float torso_lean = 0.0;

vec2 rot2d(vec2 v, float a) {
	float s = sin(a);
	float c = cos(a);
	return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

void vertex() {
	if (up_axis == 2) {
		float h = clamp(VERTEX.z / max(0.01, model_height), 0.0, 1.2);
		float hip_z = 0.52 * model_height;
		float knee_z = 0.26 * model_height;
		float sh_z = 0.80 * model_height;
		float sh_x = 0.112 * model_height;

		// 1. Legs stride + natural knee bend (VERTEX.y < 0 is front/toe in Sketchfab space)
		if (h < 0.54 && abs(VERTEX.x) < 0.155 * model_height) {
			float w_leg = smoothstep(0.54, 0.45, h);
			// VERTEX.x < 0 maps to +X (Right side) after 180Y facing in Godot
			float pitch = (VERTEX.x < 0.0 ? right_leg_pitch : left_leg_pitch) * w_leg;

			// Bend knee backward on backswing / jump
			if (h < 0.28) {
				float w_knee = smoothstep(0.28, 0.16, h);
				float knee_curl = min(0.0, pitch) * 0.65 - abs(pitch) * 0.22;
				float ky = VERTEX.y;
				float kz = VERTEX.z - knee_z;
				float s_k = sin(knee_curl * w_knee);
				float c_k = cos(knee_curl * w_knee);
				VERTEX.y = ky * c_k + kz * s_k;
				VERTEX.z = knee_z - ky * s_k + kz * c_k;
			}

			float dy = VERTEX.y;
			float dz = VERTEX.z - hip_z;
			float s = sin(pitch);
			float c = cos(pitch);
			VERTEX.y = dy * c + dz * s;
			VERTEX.z = hip_z - dy * s + dz * c;
		}
		// 2. Arms swing & weapon hold
		else if (abs(VERTEX.x) > sh_x && h > 0.36 && h < 0.88) {
			float w_arm = smoothstep(sh_x, sh_x + 0.04 * model_height, abs(VERTEX.x));
			float apitch = (VERTEX.x < 0.0 ? right_arm_pitch : left_arm_pitch) * w_arm;
			// Bring arms slightly inward from A-pose toward rifle grip when aiming
			float inward = (VERTEX.x < 0.0 ? 0.28 : 0.14) * w_arm;
			VERTEX.x -= sign(VERTEX.x) * inward * abs(VERTEX.z - sh_z);

			float dy = VERTEX.y;
			float dz = VERTEX.z - sh_z;
			float s = sin(apitch);
			float c = cos(apitch);
			VERTEX.y = dy * c + dz * s;
			VERTEX.z = sh_z - dy * s + dz * c;
		}

		// 3. Subtle upper-body sprint/crouch forward lean above hips
		if (h > 0.50 && abs(torso_lean) > 0.001) {
			float w_t = smoothstep(0.50, 0.62, h);
			float dy = VERTEX.y;
			float dz = VERTEX.z - hip_z;
			float s = sin(torso_lean * w_t);
			float c = cos(torso_lean * w_t);
			VERTEX.y = dy * c + dz * s;
			VERTEX.z = hip_z - dy * s + dz * c;
		}
	} else {
		float h = clamp(VERTEX.y / max(0.01, model_height), 0.0, 1.2);
		float hip_y = 0.52 * model_height;
		if (h < 0.54 && abs(VERTEX.x) < 0.16 * model_height) {
			float w_leg = smoothstep(0.54, 0.45, h);
			float pitch = (VERTEX.x > 0.0 ? right_leg_pitch : left_leg_pitch) * w_leg;
			vec2 rz = rot2d(vec2(VERTEX.z, VERTEX.y - hip_y), pitch);
			VERTEX.z = rz.x;
			VERTEX.y = hip_y + rz.y;
		}
	}
}

void fragment() {
	vec4 tex = texture(albedo_tex, UV);
	ALBEDO = tex.rgb * albedo_tint.rgb;
	ROUGHNESS = roughness_val;
}
