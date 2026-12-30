uniform vec3 uColor;
            uniform float uOpacity;
            varying vec2 vUv;
            void main() {
              float fadeY = pow(1.0 - vUv.y, 1.9);
              gl_FragColor = vec4(uColor, fadeY * uOpacity);
            }
