# Master English Exam Prep

Магистратураның ағылшын тілі емтиханына арналған жабық оқу платформасы.

**Автор және әкімші:** Ахат Аңсаған Қойшанұлы  
**Production backend:** Supabase project `masters-english-prep`  
**Frontend:** GitHub Pages

## Қазір дайын

- 53 grammar lesson және 53 formula card;
- 128 grammar MCQ;
- 5 пробный × 18 сұрақ;
- 114 vocabulary item және 114 vocabulary question;
- 6 Reading мәтіні + 48 сұрақ;
- 6 Listening script + 48 сұрақ;
- email/password жеке кабинеті;
- admin approval жүйесі;
- қолданушы прогресі, attempts және қате дәптері;
- admin user/content management;
- responsive интерфейс, dark mode және PWA.

## Қолжетімділік моделі

- Тіркелмеген адам контентті көрмейді.
- Жаңа аккаунт `student + pending` ретінде ашылады.
- Тек әкімші мақұлдағаннан кейін оқу материалдары ашылады.
- Әр қолданушы тек өзінің прогресі мен қателерін көреді.
- Әкімші барлық қолданушыларды және контент мәртебесін басқарады.

## Supabase

Frontend production Supabase жобасына қосылған:

```text
https://kdjrvlmffuebktmcjcrv.supabase.co
```

Браузерде тек publishable key қолданылады. Secret/service-role key repository-ге енгізілмейді. Толық сабақтар мен жауаптар GitHub-та сақталмайды; олар Supabase database ішінде RLS арқылы қорғалған.

Production admin:

```text
ansaganakhat@gmail.com
Ахат Аңсаған Қойшанұлы
role = admin
approved = true
```

## GitHub Pages deployment

Repository атауы ретінде:

```text
masters-english-exam-prep
```

ұсынылады. `main` тармағына push жасалғанда `.github/workflows/deploy-pages.yml` сайтты автоматты жариялайды.

GitHub-та бір рет:

1. **Settings → Pages** ашыңыз.
2. **Build and deployment → Source** ретінде **GitHub Actions** таңдаңыз.
3. Actions аяқталған соң сайт мына адреспен ашылады:

```text
https://ansaganakhat.github.io/masters-english-exam-prep/
```

Supabase Auth ішінде осы URL `Site URL` ретінде, ал төмендегі адрес Redirect URL ретінде болуы керек:

```text
https://ansaganakhat.github.io/masters-english-exam-prep/**
```

## Local preview

```bash
python -m http.server 8080
```

Содан кейін `http://localhost:8080` ашыңыз.

## Қауіпсіздік

- Public repository-де private seed SQL және private JSON жоқ.
- `anon` рөлінің database table құқықтары қайтарылған.
- `authenticated` құқықтары RLS арқылы шектеледі.
- Admin helper функциялары exposed API schema-дан шығарылған.
- Белгісіз немесе мақұлданбаған account оқу контентінен 0 жол көреді.
