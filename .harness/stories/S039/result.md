# S039 — 예약 화면(목록과 폼)을 고객·시술과 같은 새 디자인으로 바꾸고 휴대폰에서는 예약을 한 건씩 보여준다

## 한 일
- 예약 화면에서 영문 꼬리표·큰 제목·카드를 없애고 고객·시술과 같은 머리말(`예약` · 건수 · 설명 · 페이지 크기 · `예약 등록`)을 쓴다. 머리말과 표 사이 조건 줄에 이전 날·날짜 입력·다음 날·`오늘`·`조회`와 `취소 포함`, 오른쪽 끝에 확정 날짜를 둔다(720px 미만은 세 줄). 날짜 입력은 옆 버튼과 같은 높이다.
- 예약 표의 글자·열 폭을 디자인 규칙에 맞추고 취소 딱지를 오류 톤으로 바꿔 예약과 구분한다. 720px 미만에서는 표 대신 예약 한 건이 한 덩어리인 목록으로 보여 옆으로 밀지 않아도 시간·고객·시술·상태·버튼이 모두 보인다.
- 등록·수정·취소 폼 틀을 고객·시술 폼과 같은 모양(제목 16px, SVG 닫기, 오른쪽 정렬 두 버튼, 좁은 폭 반씩)으로 바꾸고 안쪽 글자·간격을 맞췄다. 글자 기호 아이콘(‹ › × !)은 SVG로 바꿨다. 동작·문구는 그대로다.

## 결정과 한계
- 사용자 선택: 덩어리 목록은 공용 `DataTable.Content`의 선택 사항(`narrowItem`, 켠 표만 폭 구독)으로 두고, 날짜 입력은 공용 `Input`의 `size="button"`으로 맞췄다. 예약 폼 틀은 리팩터와 정한 조합형 `DialogLayout`이다. 아이콘 라이브러리는 아이콘이 4개뿐이라 들이지 않았다.
- 검토는 refactor만 받았고 지적 하나(덩어리 목록을 켜지 않은 표도 화면 폭을 구독)를 반영했다. 검토 생략(사용자 선택): reviewer, designer, qa. 완료 조건 1~13은 브라우저 미확인이고 executor 검증(`vp check`·`vp test --run` 196개·`vp run build` 통과, 고객·시술 폴더 변경 없음)만 했다. 공용 `Badge`의 danger 톤은 `!`를 함께 그려 취소 딱지가 `! 취소`로 보인다. 쓰지 않게 된 `DataTable.Header`·`Count`·`PageSize`는 공용 테스트가 써서 남겼다(후속 정리).

## 바뀐 파일
- `client/src/features/reservations/`(목록·조건 줄·덩어리·폼), `client/src/shared/ui/input/input.tsx`, `client/src/shared/ui/data-table/data-table.tsx`·`data-table.test.tsx`

<!-- c2h:stats {"rounds":1,"max":3,"qa":false,"basis":"executor_verified","checks":["refactor"],"independent":false} -->

<!-- c2h:sealed 20261201T234415949000Z-0ec195c8a9be -->
