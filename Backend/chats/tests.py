from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase
from rest_framework_simplejwt.tokens import AccessToken

from chats.consumers import ChatConsumer
from chats.models import Chat
from accounts.models import PresenceConnection


class ChatConsumerTests(TransactionTestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user_a = user_model.objects.create_user(username="user-a")
        self.user_b = user_model.objects.create_user(username="user-b")
        self.token_a = str(AccessToken.for_user(self.user_a))
        self.token_b = str(AccessToken.for_user(self.user_b))

    def test_connected_user_receives_messages_for_new_chat(self):
        async_to_sync(self._assert_new_chat_message_received)()

    def test_presence_tracks_multiple_connections_and_last_seen(self):
        async_to_sync(self._assert_presence_lifecycle)()

    def test_typing_is_broadcast_only_to_chat_participants(self):
        async_to_sync(self._assert_typing_is_chat_scoped)()

    async def _assert_new_chat_message_received(self):
        communicator_a = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_b = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")

        try:
            connected, _ = await communicator_a.connect()
            self.assertTrue(connected)
            await communicator_a.send_json_to({"type": "auth", "token": self.token_a})
            await communicator_a.receive_json_from()

            chat_id = await self._create_chat()

            connected, _ = await communicator_b.connect()
            self.assertTrue(connected)
            await communicator_b.send_json_to({"type": "auth", "token": self.token_b})
            await communicator_b.receive_json_from()
            presence_update = await communicator_a.receive_json_from()
            self.assertEqual(presence_update["type"], "presence_update")

            await communicator_b.send_json_to({
                "type": "chat_message",
                "chat_id": chat_id,
                "content": "Hello",
            })

            message_a = await communicator_a.receive_json_from()
            message_b = await communicator_b.receive_json_from()
            self.assertEqual(message_a["type"], "chat_message")
            self.assertEqual(message_a["message"]["content"], "Hello")
            self.assertEqual(message_b, message_a)
        finally:
            await communicator_a.disconnect()
            await communicator_b.disconnect()

    async def _assert_presence_lifecycle(self):
        await self._create_chat()
        communicator_a = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_b1 = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_b2 = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")

        try:
            await self._authenticate(communicator_a, self.token_a)
            presence_snapshot = await self._authenticate(communicator_b1, self.token_b)
            self.assertEqual(
                presence_snapshot["presence"],
                [{"user_id": self.user_a.id, "is_online": True, "last_seen": None}],
            )
            online_update = await communicator_a.receive_json_from()
            self.assertEqual(online_update["type"], "presence_update")
            self.assertTrue(online_update["is_online"])

            await self._authenticate(communicator_b2, self.token_b)
            await communicator_a.receive_json_from()

            await communicator_b1.disconnect()
            self.assertEqual(await self._get_presence_count(self.user_b.id), 1)
            self.assertIsNone(await self._get_last_seen(self.user_b.id))

            await communicator_b2.disconnect()
            offline_update = await communicator_a.receive_json_from()
            self.assertEqual(offline_update["type"], "presence_update")
            self.assertFalse(offline_update["is_online"])
            self.assertIsNotNone(await self._get_last_seen(self.user_b.id))
        finally:
            await communicator_a.disconnect()

    async def _assert_typing_is_chat_scoped(self):
        chat_id = await self._create_chat()
        communicator_a = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_b = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_outsider = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        outsider_connected = False

        try:
            await self._authenticate(communicator_a, self.token_a)
            await self._authenticate(communicator_b, self.token_b)
            communicator_a_response = await communicator_a.receive_json_from()
            self.assertEqual(communicator_a_response["type"], "presence_update")

            await communicator_a.send_json_to({
                "type": "typing",
                "chat_id": chat_id,
                "is_typing": True,
            })
            typing_update = await communicator_b.receive_json_from()
            self.assertEqual(typing_update["type"], "typing")
            self.assertEqual(typing_update["chat_id"], chat_id)
            self.assertEqual(typing_update["user_id"], self.user_a.id)
            self.assertTrue(typing_update["is_typing"])

            outsider_connected, _ = await communicator_outsider.connect()
            self.assertTrue(outsider_connected)
            await communicator_outsider.send_json_to({
                "type": "auth",
                "token": str(AccessToken.for_user(await self._create_outsider())),
            })
            await communicator_outsider.receive_json_from()
            await communicator_outsider.send_json_to({
                "type": "typing",
                "chat_id": chat_id,
                "is_typing": True,
            })
            error = await communicator_outsider.receive_json_from()
            self.assertEqual(error["type"], "error")
            self.assertEqual(error["detail"], "Access denied to chat")
        finally:
            await communicator_a.disconnect()
            await communicator_b.disconnect()
            if outsider_connected:
                await communicator_outsider.disconnect()

    async def _authenticate(self, communicator, token):
        connected, _ = await communicator.connect()
        self.assertTrue(connected)
        await communicator.send_json_to({"type": "auth", "token": token})
        response = await communicator.receive_json_from()
        self.assertEqual(response["type"], "authenticated")
        return response

    @database_sync_to_async
    def _create_chat(self):
        chat = Chat.objects.create()
        chat.participants.set([self.user_a, self.user_b])
        return chat.id

    @database_sync_to_async
    def _create_outsider(self):
        return get_user_model().objects.create_user(username="outsider")

    @database_sync_to_async
    def _get_presence_count(self, user_id):
        return PresenceConnection.objects.filter(user_id=user_id).count()

    @database_sync_to_async
    def _get_last_seen(self, user_id):
        return get_user_model().objects.get(id=user_id).last_seen
