"""Localized API error/notification messages (fa, en, zh, ja, ko, ar, ru, fr).

Language comes from the Accept-Language header; default is fa. Every error
body carries a stable `code` so the frontend can map it regardless of text.
"""
from rest_framework.response import Response

from .languages import LANGUAGE_CODES

# code -> {lang: text}; fa is the source/default.
MESSAGES = {
    "generic_error": {"fa": "خطا", "en": "Error", "zh": "错误", "ja": "エラー",
                      "ko": "오류", "ar": "خطأ", "ru": "Ошибка", "fr": "Erreur"},
    "validation_error": {"fa": "داده‌های ورودی معتبر نیست", "en": "Invalid input data",
                         "zh": "输入数据无效", "ja": "入力データが無効です", "ko": "입력 데이터가 유효하지 않습니다",
                         "ar": "بيانات الإدخال غير صالحة", "ru": "Недопустимые входные данные",
                         "fr": "Données d'entrée invalides"},
    "required": {"fa": "این فیلد لازم است", "en": "This field is required", "zh": "此字段为必填项",
                 "ja": "このフィールドは必須です", "ko": "이 필드는 필수입니다", "ar": "هذا الحقل مطلوب",
                 "ru": "Это поле обязательно", "fr": "Ce champ est requis"},
    "permission_denied": {"fa": "دسترسی ندارید", "en": "Permission denied", "zh": "权限被拒绝",
                          "ja": "アクセスが拒否されました", "ko": "권한이 거부되었습니다", "ar": "تم رفض الإذن",
                          "ru": "Доступ запрещён", "fr": "Accès refusé"},
    "not_authenticated": {"fa": "ابتدا وارد شوید", "en": "Authentication required",
                          "zh": "需要身份验证", "ja": "認証が必要です", "ko": "인증이 필요합니다",
                          "ar": "المصادقة مطلوبة", "ru": "Требуется аутентификация",
                          "fr": "Authentification requise"},
    "invalid_token": {"fa": "توکن معتبر نیست", "en": "Invalid token", "zh": "令牌无效",
                      "ja": "トークンが無効です", "ko": "토큰이 유효하지 않습니다", "ar": "الرمز غير صالح",
                      "ru": "Недействительный токен", "fr": "Jeton invalide"},
    "not_found": {"fa": "یافت نشد", "en": "Not found", "zh": "未找到", "ja": "見つかりません",
                  "ko": "찾을 수 없습니다", "ar": "غير موجود", "ru": "Не найдено", "fr": "Introuvable"},
    "method_not_allowed": {"fa": "این روش مجاز نیست", "en": "Method not allowed", "zh": "方法不允许",
                           "ja": "メソッドは許可されていません", "ko": "허용되지 않은 메서드입니다",
                           "ar": "الطريقة غير مسموحة", "ru": "Метод не разрешён", "fr": "Méthode non autorisée"},
    "throttled": {"fa": "درخواست‌ها بیش از حد است، کمی بعد دوباره تلاش کنید",
                  "en": "Too many requests, please try again later", "zh": "请求过多，请稍后重试",
                  "ja": "リクエストが多すぎます。後でもう一度お試しください",
                  "ko": "요청이 너무 많습니다. 나중에 다시 시도하세요",
                  "ar": "طلبات كثيرة جدًا، حاول مرة أخرى لاحقًا",
                  "ru": "Слишком много запросов, попробуйте позже",
                  "fr": "Trop de requêtes, réessayez plus tard"},
    "invalid_credentials": {"fa": "نام کاربری یا رمز عبور اشتباه است",
                            "en": "Incorrect username or password", "zh": "用户名或密码不正确",
                            "ja": "ユーザー名またはパスワードが正しくありません",
                            "ko": "사용자 이름 또는 비밀번호가 올바르지 않습니다",
                            "ar": "اسم المستخدم أو كلمة المرور غير صحيحة",
                            "ru": "Неверное имя пользователя или пароль",
                            "fr": "Nom d'utilisateur ou mot de passe incorrect"},
    "invalid_code": {"fa": "کد اشتباه یا منقضی است", "en": "Code is incorrect or expired",
                     "zh": "验证码不正确或已过期", "ja": "コードが正しくないか期限切れです",
                     "ko": "코드가 올바르지 않거나 만료되었습니다", "ar": "الرمز غير صحيح أو منتهي الصلاحية",
                     "ru": "Код неверен или истёк", "fr": "Code incorrect ou expiré"},
    "two_factor_challenge_expired": {"fa": "چالش تایید دو مرحله ای منقضی شده است",
                                     "en": "Two-factor challenge has expired",
                                     "zh": "双重验证挑战已过期", "ja": "二要素認証のチャレンジが期限切れです",
                                     "ko": "2단계 인증 챌린지가 만료되었습니다",
                                     "ar": "انتهت صلاحية تحدي التحقق بخطوتين",
                                     "ru": "Запрос двухфакторной проверки истёк",
                                     "fr": "Le défi d'authentification à deux facteurs a expiré"},
    "two_factor_code_invalid": {"fa": "کد تایید دو مرحله ای اشتباه است",
                                "en": "Incorrect two-factor code", "zh": "双重验证码不正确",
                                "ja": "二要素認証コードが正しくありません", "ko": "2단계 인증 코드가 올바르지 않습니다",
                                "ar": "رمز التحقق بخطوتين غير صحيح",
                                "ru": "Неверный код двухфакторной проверки",
                                "fr": "Code à deux facteurs incorrect"},
    "captcha_invalid": {"fa": "کپچا اشتباه است", "en": "Captcha is incorrect", "zh": "验证码不正确",
                        "ja": "キャプチャが正しくありません", "ko": "캡차가 올바르지 않습니다",
                        "ar": "رمز التحقق غير صحيح", "ru": "Капча введена неверно", "fr": "Captcha incorrect"},
    "google_invalid": {"fa": "اعتبار گوگل نامعتبر است", "en": "Invalid Google credential",
                       "zh": "Google 凭据无效", "ja": "Google の認証情報が無効です",
                       "ko": "Google 자격 증명이 유효하지 않습니다", "ar": "بيانات اعتماد Google غير صالحة",
                       "ru": "Недействительные учётные данные Google",
                       "fr": "Identifiant Google invalide"},
    "google_not_linked": {"fa": "این حساب گوگل به پرسنل وصل نیست",
                          "en": "This Google account is not linked to staff",
                          "zh": "此 Google 帐户未与员工关联",
                          "ja": "この Google アカウントはスタッフに連携されていません",
                          "ko": "이 Google 계정은 직원과 연결되어 있지 않습니다",
                          "ar": "حساب Google هذا غير مرتبط بالموظفين",
                          "ru": "Этот аккаунт Google не связан с сотрудником",
                          "fr": "Ce compte Google n'est pas lié au personnel"},
    "google_not_configured": {"fa": "ورود گوگل تنظیم نشده است",
                              "en": "Google login is not configured", "zh": "未配置 Google 登录",
                              "ja": "Google ログインが設定されていません",
                              "ko": "Google 로그인이 구성되지 않았습니다",
                              "ar": "لم يتم إعداد تسجيل الدخول عبر Google",
                              "ru": "Вход через Google не настроен",
                              "fr": "La connexion Google n'est pas configurée"},
    "telegram_not_configured": {"fa": "ورود تلگرام تنظیم نشده است",
                                "en": "Telegram login is not configured", "zh": "未配置 Telegram 登录",
                                "ja": "Telegram ログインが設定されていません",
                                "ko": "Telegram 로그인이 구성되지 않았습니다",
                                "ar": "لم يتم إعداد تسجيل الدخول عبر Telegram",
                                "ru": "Вход через Telegram не настроен",
                                "fr": "La connexion Telegram n'est pas configurée"},
    "telegram_signature_invalid": {"fa": "امضای تلگرام نامعتبر است",
                                   "en": "Invalid Telegram signature", "zh": "Telegram 签名无效",
                                   "ja": "Telegram の署名が無効です", "ko": "Telegram 서명이 유효하지 않습니다",
                                   "ar": "توقيع Telegram غير صالح",
                                   "ru": "Недействительная подпись Telegram",
                                   "fr": "Signature Telegram invalide"},
    "telegram_expired": {"fa": "ورود تلگرام منقضی شده است", "en": "Telegram login has expired",
                         "zh": "Telegram 登录已过期", "ja": "Telegram ログインの期限が切れました",
                         "ko": "Telegram 로그인이 만료되었습니다",
                         "ar": "انتهت صلاحية تسجيل الدخول عبر Telegram",
                         "ru": "Срок входа через Telegram истёк",
                         "fr": "La connexion Telegram a expiré"},
    "telegram_not_linked": {"fa": "این حساب تلگرام به پرسنل وصل نیست",
                            "en": "This Telegram account is not linked to staff",
                            "zh": "此 Telegram 帐户未与员工关联",
                            "ja": "この Telegram アカウントはスタッフに連携されていません",
                            "ko": "이 Telegram 계정은 직원과 연결되어 있지 않습니다",
                            "ar": "حساب Telegram هذا غير مرتبط بالموظفين",
                            "ru": "Этот аккаунт Telegram не связан с сотрудником",
                            "fr": "Ce compte Telegram n'est pas lié au personnel"},
    "refresh_required": {"fa": "توکن تازه‌سازی لازم است", "en": "Refresh token is required",
                         "zh": "需要刷新令牌", "ja": "リフレッシュトークンが必要です",
                         "ko": "새로 고침 토큰이 필요합니다", "ar": "رمز التحديث مطلوب",
                         "ru": "Требуется токен обновления", "fr": "Le jeton d'actualisation est requis"},
    "refresh_invalid": {"fa": "توکن تازه‌سازی معتبر نیست", "en": "Refresh token is invalid",
                        "zh": "刷新令牌无效", "ja": "リフレッシュトークンが無効です",
                        "ko": "새로 고침 토큰이 유효하지 않습니다", "ar": "رمز التحديث غير صالح",
                        "ru": "Токен обновления недействителен", "fr": "Jeton d'actualisation invalide"},
    "password_too_short": {"fa": "رمز عبور حداقل ۸ حرف باشد",
                           "en": "Password must be at least 8 characters",
                           "zh": "密码至少需要 8 个字符", "ja": "パスワードは8文字以上必要です",
                           "ko": "비밀번호는 최소 8자 이상이어야 합니다",
                           "ar": "يجب أن تكون كلمة المرور 8 أحرف على الأقل",
                           "ru": "Пароль должен быть не короче 8 символов",
                           "fr": "Le mot de passe doit comporter au moins 8 caractères"},
    "current_password_wrong": {"fa": "رمز عبور فعلی اشتباه است",
                               "en": "Current password is incorrect", "zh": "当前密码不正确",
                               "ja": "現在のパスワードが正しくありません", "ko": "현재 비밀번호가 올바르지 않습니다",
                               "ar": "كلمة المرور الحالية غير صحيحة", "ru": "Текущий пароль неверен",
                               "fr": "Le mot de passe actuel est incorrect"},
    "delete_confirm_mismatch": {"fa": "تایید حذف درست نیست",
                                "en": "Delete confirmation does not match",
                                "zh": "删除确认不匹配", "ja": "削除の確認が一致しません",
                                "ko": "삭제 확인이 일치하지 않습니다", "ar": "تأكيد الحذف غير متطابق",
                                "ru": "Подтверждение удаления не совпадает",
                                "fr": "La confirmation de suppression ne correspond pas"},
    "shell_forbidden": {"fa": "استفاده از دستورات پر ریسک مجاز نیست",
                        "en": "High-risk commands are not allowed", "zh": "不允许使用高风险命令",
                        "ja": "高リスクコマンドは許可されていません", "ko": "고위험 명령은 허용되지 않습니다",
                        "ar": "الأوامر عالية الخطورة غير مسموحة",
                        "ru": "Команды высокого риска запрещены",
                        "fr": "Les commandes à haut risque ne sont pas autorisées"},
    "shell_multiline_required": {"fa": "دستورات حتما باید زیر هم باشند و حداقل دو خط لازم است",
                                 "en": "Commands must be on separate lines, at least two lines",
                                 "zh": "命令必须分行，至少两行",
                                 "ja": "コマンドは行ごとに分け、少なくとも2行必要です",
                                 "ko": "명령은 줄마다 나누어야 하며 최소 두 줄이 필요합니다",
                                 "ar": "يجب أن تكون الأوامر في أسطر منفصلة، سطران على الأقل",
                                 "ru": "Команды должны быть на отдельных строках, минимум две строки",
                                 "fr": "Les commandes doivent être sur des lignes séparées, au moins deux lignes"},
    "shell_english_required": {"fa": "دستورات حتما باید به انگلیسی وارد شوند",
                               "en": "Commands must be entered in English", "zh": "命令必须用英文输入",
                               "ja": "コマンドは英語で入力する必要があります",
                               "ko": "명령은 영어로 입력해야 합니다",
                               "ar": "يجب إدخال الأوامر باللغة الإنجليزية",
                               "ru": "Команды должны вводиться на английском языке",
                               "fr": "Les commandes doivent être saisies en anglais"},
    "shell_wrong_device": {"fa": "شل مربوط به این دستگاه نیست",
                           "en": "Shell does not belong to this device", "zh": "此 Shell 不属于该设备",
                           "ja": "このシェルはこのデバイスのものではありません",
                           "ko": "이 셸은 이 장치에 속하지 않습니다",
                           "ar": "هذا الشل لا ينتمي إلى هذا الجهاز",
                           "ru": "Эта оболочка не принадлежит этому устройству",
                           "fr": "Ce shell n'appartient pas à cet appareil"},
    "monitor_connection_failed": {"fa": "اتصال به سرور پایشگر ترافیک برقرار نشد؛ ورودی مشخص‌شده را بررسی کنید",
                                  "en": "Could not connect to the traffic monitor server; check the highlighted field",
                                  "zh": "无法连接到流量监控服务器；请检查标出的字段",
                                  "ja": "トラフィックモニターサーバーに接続できません。表示された項目を確認してください",
                                  "ko": "트래픽 모니터 서버에 연결할 수 없습니다. 표시된 필드를 확인하세요",
                                  "ar": "تعذر الاتصال بخادم مراقبة حركة المرور؛ تحقق من الحقل المحدد",
                                  "ru": "Не удалось подключиться к серверу мониторинга трафика; проверьте отмеченное поле",
                                  "fr": "Connexion au serveur de surveillance du trafic impossible ; vérifiez le champ indiqué"},
    "monitor_field_invalid": {"fa": "این ورودی اشتباه است", "en": "This field is incorrect",
                              "zh": "此字段不正确", "ja": "この項目が正しくありません",
                              "ko": "이 필드가 올바르지 않습니다", "ar": "هذا الحقل غير صحيح",
                              "ru": "Это поле заполнено неверно", "fr": "Ce champ est incorrect"},
    "connection_success": {"fa": "اتصال موفقیت آمیز بود", "en": "Connection successful",
                           "zh": "连接成功", "ja": "接続に成功しました", "ko": "연결에 성공했습니다",
                           "ar": "تم الاتصال بنجاح", "ru": "Подключение успешно",
                           "fr": "Connexion réussie"},
    "collect_failed": {"fa": "جمع‌آوری اطلاعات ترافیک ناموفق بود",
                       "en": "Traffic collection failed", "zh": "流量采集失败",
                       "ja": "トラフィック収集に失敗しました", "ko": "트래픽 수집에 실패했습니다",
                       "ar": "فشل جمع بيانات حركة المرور", "ru": "Сбор трафика не удался",
                       "fr": "La collecte du trafic a échoué"},
    "traffic_amount_invalid": {"fa": "مقدار ترافیک باید عدد مثبت بر حسب گیگابایت باشد",
                               "en": "Traffic amount must be a positive number in gigabytes",
                               "zh": "流量值必须是正数（GB）",
                               "ja": "トラフィック量はギガバイト単位の正の数値である必要があります",
                               "ko": "트래픽 양은 기가바이트 단위의 양수여야 합니다",
                               "ar": "يجب أن تكون كمية حركة المرور رقمًا موجبًا بالجيجابايت",
                               "ru": "Объём трафика должен быть положительным числом в гигабайтах",
                               "fr": "Le volume de trafic doit être un nombre positif en gigaoctets"},
    "service_blocked": {"fa": "سرویس مسدود شده است و ترافیک به آن اضافه نمی‌شود",
                        "en": "Service is blocked; traffic cannot be added",
                        "zh": "服务已被封锁，无法添加流量", "ja": "サービスはブロックされています",
                        "ko": "서비스가 차단되어 트래픽을 추가할 수 없습니다",
                        "ar": "الخدمة محظورة ولا يمكن إضافة حركة مرور",
                        "ru": "Сервис заблокирован, трафик добавить нельзя",
                        "fr": "Le service est bloqué, impossible d'ajouter du trafic"},
    "traffic_exhausted": {"fa": "ترافیک سرویس تمام شده است",
                          "en": "Service traffic is exhausted",
                          "zh": "服务流量已耗尽", "ja": "サービスのトラフィックが尽きました",
                          "ko": "서비스 트래픽이 소진되었습니다", "ar": "نفدت حركة مرور الخدمة",
                          "ru": "Трафик сервиса исчерпан", "fr": "Le trafic du service est épuisé"},
    "positive_number_required": {"fa": "عدد مثبت لازم است", "en": "A positive number is required",
                                 "zh": "需要正数", "ja": "正の数値が必要です", "ko": "양수가 필요합니다",
                                 "ar": "يلزم رقم موجب", "ru": "Требуется положительное число",
                                 "fr": "Un nombre positif est requis"},
    "language_unsupported": {"fa": "زبان پشتیبانی نمی‌شود", "en": "Language is not supported",
                             "zh": "不支持该语言", "ja": "この言語はサポートされていません",
                             "ko": "지원되지 않는 언어입니다", "ar": "اللغة غير مدعومة",
                             "ru": "Язык не поддерживается", "fr": "Langue non prise en charge"},
    "session_hours_invalid": {"fa": "مدت سشن باید عددی بین ۱ تا ۷۲۰ ساعت باشد",
                              "en": "Session duration must be a number between 1 and 720 hours",
                              "zh": "会话时长必须是 1 到 720 小时之间的数字",
                              "ja": "セッション時間は1〜720時間の数値である必要があります",
                              "ko": "세션 시간은 1~720시간 사이의 숫자여야 합니다",
                              "ar": "يجب أن تكون مدة الجلسة رقمًا بين 1 و720 ساعة",
                              "ru": "Длительность сессии должна быть числом от 1 до 720 часов",
                              "fr": "La durée de session doit être un nombre entre 1 et 720 heures"},
    "english_only": {"fa": "باید حتما به انگلیسی باشد", "en": "Must be in English only",
                     "zh": "必须仅使用英文", "ja": "英語のみで入力する必要があります",
                     "ko": "영어로만 입력해야 합니다", "ar": "يجب أن يكون باللغة الإنجليزية فقط",
                     "ru": "Должно быть только на английском языке",
                     "fr": "Doit être uniquement en anglais"},
    "interface_name_invalid": {"fa": "نام اینترفیس باید عددی با / یا . باشد",
                               "en": "Interface name must be numeric with / or .",
                               "zh": "接口名称必须是带 / 或 . 的数字",
                               "ja": "インターフェース名は / または . を含む数値である必要があります",
                               "ko": "인터페이스 이름은 / 또는 . 가 있는 숫자여야 합니다",
                               "ar": "يجب أن يكون اسم الواجهة رقميًا مع / أو .",
                               "ru": "Имя интерфейса должно быть числовым с / или .",
                               "fr": "Le nom de l'interface doit être numérique avec / ou ."},
    "bandwidth_invalid": {"fa": "پهنای باند باید عددی و بر حسب مگابیت باشد",
                          "en": "Bandwidth must be numeric, in megabits", "zh": "带宽必须是数字，单位为 Mbps",
                          "ja": "帯域幅はメガビット単位の数値である必要があります",
                          "ko": "대역폭은 메가비트 단위의 숫자여야 합니다",
                          "ar": "يجب أن يكون عرض النطاق رقميًا بالميجابت",
                          "ru": "Пропускная способность должна быть числом в мегабитах",
                          "fr": "La bande passante doit être numérique, en mégabits"},
    "invalid_date": {"fa": "تاریخ درست نیست", "en": "Invalid date", "zh": "日期无效",
                     "ja": "日付が無効です", "ko": "날짜가 유효하지 않습니다", "ar": "التاريخ غير صالح",
                     "ru": "Недопустимая дата", "fr": "Date invalide"},
    "api_key_invalid": {"fa": "کلید وب سرویس نامعتبر است", "en": "Invalid API key",
                        "zh": "API 密钥无效", "ja": "API キーが無効です", "ko": "API 키가 유효하지 않습니다",
                        "ar": "مفتاح واجهة البرمجة غير صالح", "ru": "Недействительный ключ API",
                        "fr": "Clé API invalide"},
    "api_key_permission": {"fa": "دسترسی این کلید کافی نیست",
                           "en": "This API key does not have sufficient permission",
                           "zh": "此 API 密钥权限不足", "ja": "この API キーには十分な権限がありません",
                           "ko": "이 API 키의 권한이 충분하지 않습니다",
                           "ar": "هذا المفتاح لا يملك صلاحية كافية",
                           "ru": "У этого ключа API недостаточно прав",
                           "fr": "Cette clé API n'a pas les autorisations suffisantes"},
    "code_sent_if_exists": {"fa": "اگر حساب وجود داشته باشد کد ارسال شد",
                            "en": "If the account exists, a code has been sent",
                            "zh": "如果帐户存在，验证码已发送",
                            "ja": "アカウントが存在する場合、コードが送信されました",
                            "ko": "계정이 있으면 코드가 전송되었습니다",
                            "ar": "إذا كان الحساب موجودًا فقد تم إرسال الرمز",
                            "ru": "Если аккаунт существует, код отправлен",
                            "fr": "Si le compte existe, un code a été envoyé"},
    "code_sent_if_phone_registered": {"fa": "اگر شماره ثبت شده باشد کد ارسال شد",
                                      "en": "If the number is registered, a code has been sent",
                                      "zh": "如果号码已注册，验证码已发送",
                                      "ja": "番号が登録されている場合、コードが送信されました",
                                      "ko": "번호가 등록되어 있으면 코드가 전송되었습니다",
                                      "ar": "إذا كان الرقم مسجلًا فقد تم إرسال الرمز",
                                      "ru": "Если номер зарегистрирован, код отправлен",
                                      "fr": "Si le numéro est enregistré, un code a été envoyé"},
    "password_changed": {"fa": "رمز عبور تغییر کرد", "en": "Password changed", "zh": "密码已更改",
                         "ja": "パスワードが変更されました", "ko": "비밀번호가 변경되었습니다",
                         "ar": "تم تغيير كلمة المرور", "ru": "Пароль изменён", "fr": "Mot de passe modifié"},
    "two_factor_enabled": {"fa": "تایید دو مرحله ای فعال شد", "en": "Two-factor authentication enabled",
                           "zh": "双重验证已启用", "ja": "二要素認証が有効になりました",
                           "ko": "2단계 인증이 활성화되었습니다", "ar": "تم تفعيل التحقق بخطوتين",
                           "ru": "Двухфакторная проверка включена",
                           "fr": "Authentification à deux facteurs activée"},
    "two_factor_disabled": {"fa": "تایید دو مرحله ای غیرفعال شد",
                            "en": "Two-factor authentication disabled", "zh": "双重验证已禁用",
                            "ja": "二要素認証が無効になりました", "ko": "2단계 인증이 비활성화되었습니다",
                            "ar": "تم إيقاف التحقق بخطوتين", "ru": "Двухфакторная проверка отключена",
                            "fr": "Authentification à deux facteurs désactivée"},
}

# Known raw strings (fa source / DRF English) -> stable code, for serializer and
# framework validation messages that are raised as plain text.
KNOWN_TEXT_CODES = {}
for _code, _texts in MESSAGES.items():
    for _text in _texts.values():
        KNOWN_TEXT_CODES.setdefault(_text, _code)
KNOWN_TEXT_CODES.update({
    "This field is required.": "required",
    "این فیلد الزامی است.": "required",
    "این مقدار لازم است.": "required",
    "این فیلد نمی‌تواند خالی باشد.": "required",
    "این فیلد نمی تواند خالی باشد.": "required",
    "این فیلد نمی‌تواند پوچ باشد.": "required",
    "This field may not be blank.": "required",
    "This field may not be null.": "required",
    "مقدار تاییدی با مقدار اصلی برابر نیست": "delete_confirm_mismatch",
    "لازم است": "required",
    "عدد مثبت لازم است": "positive_number_required",
    "دستور پر ریسک مجاز نیست": "shell_forbidden",
    "کد اشتباه است": "invalid_code",
    "Not found.": "not_found",
    "Authentication credentials were not provided.": "not_authenticated",
    "You do not have permission to perform this action.": "permission_denied",
    "Given token not valid for any token type": "invalid_token",
    "Token is invalid or expired": "invalid_token",
})


def request_language(request):
    """Accept-Language -> supported code (prefix match, q-values honored); default fa."""
    header = ""
    if request is not None:
        header = request.headers.get("Accept-Language", "") if hasattr(request, "headers") \
            else request.META.get("HTTP_ACCEPT_LANGUAGE", "")
    candidates = []
    for part in str(header).split(","):
        bits = [b.strip() for b in part.split(";")]
        if not bits or not bits[0]:
            continue
        quality = 1.0
        for param in bits[1:]:
            if param.startswith("q="):
                try:
                    quality = float(param[2:])
                except ValueError:
                    quality = 0.0
        candidates.append((quality, bits[0].lower()))
    for _, tag in sorted(candidates, key=lambda item: -item[0]):
        code = tag.split("-")[0]
        if code in LANGUAGE_CODES:
            return code
    return "fa"


def translate(code, lang):
    texts = MESSAGES.get(code, MESSAGES["generic_error"])
    return texts.get(lang) or texts["fa"]


def localize_text(text, lang):
    """Localize a known raw message; unknown text is returned unchanged."""
    code = KNOWN_TEXT_CODES.get(str(text))
    if code:
        return translate(code, lang), code
    # Serializer english-only messages embed a label: "<label> باید حتما به انگلیسی باشد"
    if str(text).endswith("باید حتما به انگلیسی باشد"):
        return translate("english_only", lang), "english_only"
    return str(text), None


def error_response(request, code, status_code=400, field=None, diagnostic=None):
    lang = request_language(request)
    detail = translate(code, lang)
    body = {"detail": detail, "code": code,
            "fields": {field: [detail]} if field else {}}
    if diagnostic:
        body["diagnostic"] = str(diagnostic)[:500]
    return Response(body, status=status_code)


def ok_detail(request, code):
    return {"detail": translate(code, request_language(request)), "code": code}
