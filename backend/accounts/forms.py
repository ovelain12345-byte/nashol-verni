from django import forms
from django.contrib.auth.forms import (
    AdminPasswordChangeForm,
    AdminUserCreationForm,
    ReadOnlyPasswordHashField,
)

from .models import User


class UserCreationForm(AdminUserCreationForm):
    """Форма добавления пользователя в админке (e-mail + имя + пароль)."""

    class Meta:
        model = User
        fields = ("email", "name", "phone")

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("Пользователь с таким e-mail уже существует.")
        return email

    def clean_name(self):
        name = (self.cleaned_data.get("name") or "").strip()
        if not name:
            raise forms.ValidationError("Укажите имя.")
        return name


class UserChangeForm(forms.ModelForm):
    """Форма редактирования пользователя в админке."""

    password = ReadOnlyPasswordHashField(
        label="Пароль",
        help_text=(
            "Пароли хранятся в виде хеша — посмотреть его нельзя. "
            "Изменить пароль можно по ссылке «Изменить пароль»."
        ),
    )

    class Meta:
        model = User
        fields = (
            "email",
            "name",
            "phone",
            "email_verified",
            "is_active",
            "is_staff",
            "is_superuser",
            "groups",
            "user_permissions",
        )

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip().lower()
        queryset = User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk)
        if queryset.exists():
            raise forms.ValidationError("Пользователь с таким e-mail уже существует.")
        return email


class UserPasswordChangeForm(AdminPasswordChangeForm):
    """Смена пароля пользователя из админки."""

    class Meta:
        model = User
        fields = ("password",)
