# 1단계 그림 만들기: 벽의 안내도를 휴대폰으로 찍는 장면

홈 화면 설명 구간 1단계("벽에 붙은 안내도를 휴대폰으로 찍습니다")에 들어갈 그림이다.
이미지 생성 AI(ChatGPT 이미지, Gemini, Midjourney, Firefly 등)에 아래 참고 사진을 붙이고 프롬프트를 넣는다.

## 붙일 참고 사진

- `build/ref/capture_reference_kci4F.jpg` (2000 × 962)
  - 정보관 4층 안내도 사진. 교수 이름은 이미 흐려 둔 판본이다.
  - 원본 이름이 보이는 사진(`~/onboard_robot_20261001/map_gen/inputs/...`)은 외부 AI 에 올리지 않는다.
- 참고 사진을 붙일 수 없는 도구라면 프롬프트의 안내도 묘사만으로 만든다.

## 프롬프트 (영어, 대부분의 도구에서 더 잘 듣는다)

```
Photorealistic over-the-shoulder photo inside a Korean university building lobby.
A person's hand holds a modern smartphone horizontally (landscape), pointing it at a
floor plan directory sign mounted on a light gray wall. The phone screen shows the
camera app viewfinder with the floor plan framed in it and a round white shutter
button on the right edge of the screen.

The wall sign is a wide (about 2:1) printed floor plan behind clear acrylic. Use the
attached reference image for its layout and colors: navy-blue wall lines on a white
background, a row of small yellow rooms at the top left, purple rooms at the top
right, pink rooms along the middle, a red evacuation route with arrows along the
corridor, and a large "4F" mark at the top left.

Camera: three-quarter view from slightly behind and to the left of the person, so
both the phone screen and the real sign are visible. The sign is seen at a slight
angle to show depth. The phone and the sign are in focus; the surrounding wall is
softly blurred. Soft, cool indoor light with a faint reflection on the acrylic.

Colors: cool and muted, slate navy (#2b3747), light blue-gray (#d5dce4), off-white.
No faces, no readable personal names, no brand logos on the phone. Natural hand with
five fingers. Aspect ratio 16:9, high resolution.
```

제외할 것(도구에 negative prompt 칸이 있으면):

```
extra fingers, distorted hands, warped or gibberish text, brand logos, faces,
people's names, cartoon, illustration, oversaturated colors, dark moody lighting
```

## 프롬프트 (한국어)

```
한국 대학 건물 로비에서 어깨 너머로 찍은 사실적인 사진.
한 사람이 최신 스마트폰을 가로로 들고, 밝은 회색 벽에 붙은 층 안내도를 찍고 있다.
휴대폰 화면에는 카메라 앱이 켜져 있고 안내도가 화면 안에 담겨 있으며, 화면 오른쪽 끝에
흰색 둥근 셔터 버튼이 있다.

벽의 안내도는 투명 아크릴 뒤에 인쇄된 가로로 긴(약 2:1) 평면도다. 배치와 색은 첨부한
참고 사진을 따른다: 흰 바탕에 남색 벽선, 왼쪽 위 노란 작은 방들, 오른쪽 위 보라색 방들,
가운데 분홍색 방들, 복도를 따라가는 빨간 피난경로 화살표, 왼쪽 위의 큰 "4F" 표시.

구도: 사람의 왼쪽 뒤에서 비스듬히 본 3/4 시점. 휴대폰 화면과 실제 안내도가 함께 보이고,
안내도는 깊이가 느껴지게 약간 비스듬하다. 휴대폰과 안내도는 초점이 맞고 주변 벽은 부드럽게
흐리다. 차분하고 시원한 실내 조명, 아크릴에 옅은 반사.

색감: 차분한 남회색(#2b3747), 밝은 청회색(#d5dce4), 흰색 계열.
얼굴·읽을 수 있는 사람 이름·휴대폰 상표 없음. 손가락 다섯 개의 자연스러운 손. 16:9, 고해상도.
```

## 만든 뒤 사이트에 넣기

```
python3 build/add_capture.py 내려받은그림.png
```

- 가운데 기준으로 1.91 : 1 로 잘라 `assets/img/explain/00_capture.webp` (1600 × 840) 에 저장한다.
- 저장하면 홈 1단계에 바로 보인다(새로 고침). 파일이 없으면 원본 사진 + 휴대폰 틀 그림이 대신 보인다.
- 안내도 속 글자가 뭉개져도 괜찮다. 다만 사람 이름처럼 읽히는 글자가 생겼으면 쓰지 않는다.
